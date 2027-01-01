import { GridStoreImpl } from '../store';
import {
  signalRegistry,
  computedRegistry,
  ownershipMap,
  resetTracking,
} from '../tracking';
import { getEventLog, getCurrentParentAction, resetDebug } from '../debug';
import { flushEffects, resetScheduler } from '../effect-scheduler';

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('GridStore reactive isolation', () => {
  beforeEach(() => {
    resetTracking();
    resetDebug();
    resetScheduler();
  });

  it('keeps registries, ownership, and debugGraph isolated across simultaneous stores', () => {
    const storeA = new GridStoreImpl();
    const storeB = new GridStoreImpl();

    storeA.extend('rows.raw', [1, 2], 'core', 0);
    storeB.extend('rows.raw', [3, 4, 5], 'core', 0);
    storeA.extend('onlyA', 'a', 'plugin-x', 0);
    storeB.extend('onlyB', 'b', 'plugin-x', 0);

    expect(storeA.get('rows.raw')).toEqual([1, 2]);
    expect(storeB.get('rows.raw')).toEqual([3, 4, 5]);
    expect(Object.keys(storeA.debugGraph()).sort()).toEqual(['onlyA', 'rows.raw']);
    expect(Object.keys(storeB.debugGraph()).sort()).toEqual(['onlyB', 'rows.raw']);

    // Nothing leaked into global registries
    expect(signalRegistry.size).toBe(0);
    expect(computedRegistry.size).toBe(0);
    expect(ownershipMap.size).toBe(0);

    // Disposing plugin-x on A must not remove B's plugin-x signals
    storeA.disposePlugin('plugin-x');
    expect(storeA.get('onlyA')).toBeUndefined();
    expect(storeB.get('onlyB')).toBe('b');

    // Disposing all of A must not affect B
    storeA.disposeAll();
    expect(storeB.get('rows.raw')).toEqual([3, 4, 5]);
    expect(storeB.get('onlyB')).toBe('b');
    expect(Object.keys(storeB.debugGraph()).sort()).toEqual(['onlyB', 'rows.raw']);

    storeB.disposeAll();
  });

  it('isolates phantom dependencies between simultaneous stores', () => {
    const storeA = new GridStoreImpl();
    const storeB = new GridStoreImpl();

    storeA.computed('derived', () => storeA.get('shared.key'), 'core');
    expect(storeA.get('derived')).toBeUndefined();

    // Extending on B must NOT activate A's phantom dependency
    storeB.extend('shared.key', 123, 'core');
    expect(storeA.get('derived')).toBeUndefined();
    expect(storeB.get('shared.key')).toBe(123);

    // Extending on A activates only A
    storeA.extend('shared.key', 456, 'core');
    expect(storeA.get('derived')).toBe(456);
    expect(storeB.get('shared.key')).toBe(123);

    storeA.disposeAll();
    storeB.disposeAll();
  });

  it('isolates evaluation phase stack across stores', () => {
    const storeA = new GridStoreImpl();
    const storeB = new GridStoreImpl();

    storeA.extend('highA', 10, 'core', 20);
    storeB.extend('highB', 99, 'core', 20);

    // Same-store phase violation still throws
    storeA.computed('badA', () => storeA.get('highA'), 'core', 10);
    expect(() => storeA.get('badA')).toThrow(/Phase violation/);

    // Cross-store read must not inherit storeA's phase frame
    storeA.computed('crossRead', () => storeB.get('highB'), 'core', 10);
    expect(storeA.get('crossRead')).toBe(99);

    storeA.disposeAll();
    storeB.disposeAll();
  });

  it('does not drop store B pending effects when store A is destroyed or global scheduler resets', () => {
    const storeA = new GridStoreImpl();
    const storeB = new GridStoreImpl();

    storeA.extend('count', 0, 'core');
    storeB.extend('count', 0, 'core');

    const runsA: number[] = [];
    const runsB: number[] = [];

    storeA.effect('eff', () => {
      runsA.push(storeA.get('count') as number);
    }, 'core');
    storeB.effect('eff', () => {
      runsB.push(storeB.get('count') as number);
    }, 'core');

    storeA.set('count', 1);
    storeB.set('count', 2);

    // Destroy A and reset global default scheduler
    storeA.disposeAll();
    resetScheduler();

    // B's pending effect must still flush and run
    flushEffects();
    expect(runsA).toEqual([0]);
    expect(runsB).toEqual([0, 2]);

    storeB.disposeAll();
  });

  it('isolates debug event logs and parent action tracking across stores', () => {
    const storeA = new GridStoreImpl();
    const storeB = new GridStoreImpl();

    storeA.extend('v', 0, 'core');
    storeB.extend('v', 0, 'core');

    let globalParentDuringA: string | undefined;
    let storeBParentDuringA: string | undefined;

    storeA.action('actA', () => {
      globalParentDuringA = getCurrentParentAction();
      storeBParentDuringA = storeB.debug.getCurrentParentAction();
    }, 'core');

    storeA.exec('actA');
    expect(globalParentDuringA).toBeUndefined();
    expect(storeBParentDuringA).toBeUndefined();

    storeA.set('v', 1);
    storeB.set('v', 2);

    // Global event log must remain empty (no SSR retention)
    expect(getEventLog()).toHaveLength(0);

    // Disposing A must not wipe B's debug log
    storeA.disposeAll();
    expect(storeB.debug.getEventLog().some((e) => e.newValue === 2)).toBe(true);

    storeB.disposeAll();
  });

  it('isolates asyncComputed lifecycle across simultaneous stores', async () => {
    const storeA = new GridStoreImpl();
    const storeB = new GridStoreImpl();

    storeA.extend('input', 1, 'core');
    storeB.extend('input', 10, 'core');

    storeA.asyncComputed(
      'result',
      () => {
        const val = storeA.get('input') as number;
        return async () => {
          await flushMicrotasks();
          return val * 2;
        };
      },
      'async-owner',
      0
    );
    storeB.asyncComputed(
      'result',
      () => {
        const val = storeB.get('input') as number;
        return async () => {
          await flushMicrotasks();
          return val * 3;
        };
      },
      'async-owner',
      0
    );

    flushEffects();
    storeA.disposeAll();

    await flushMicrotasks();
    await flushMicrotasks();

    expect(storeA.get('result')).toBeUndefined();
    expect(storeB.get('result')).toBe(30);

    storeB.disposeAll();
  });

  it('cancels pending SSR timeout handles on disposeAll without affecting other stores', () => {
    jest.useFakeTimers();
    const origRaf = (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
    const origCancelRaf = (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame;
    delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
    delete (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame;

    try {
      const storeA = new GridStoreImpl();
      const storeB = new GridStoreImpl();

      storeA.extend('x', 0, 'core');
      storeB.extend('x', 0, 'core');

      const seenA: number[] = [];
      const seenB: number[] = [];

      storeA.effect('eff', () => {
        seenA.push(storeA.get('x') as number);
      }, 'core');
      storeB.effect('eff', () => {
        seenB.push(storeB.get('x') as number);
      }, 'core');

      storeA.set('x', 1);
      storeB.set('x', 2);

      expect(jest.getTimerCount()).toBe(2);

      storeA.disposeAll();
      expect(jest.getTimerCount()).toBe(1);

      jest.runOnlyPendingTimers();
      expect(seenA).toEqual([0]);
      expect(seenB).toEqual([0, 2]);
      expect(jest.getTimerCount()).toBe(0);

      storeB.disposeAll();
    } finally {
      if (origRaf !== undefined) {
        (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = origRaf;
      }
      if (origCancelRaf !== undefined) {
        (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = origCancelRaf;
      }
      jest.useRealTimers();
    }
  });
});
