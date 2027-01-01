import { ZenGridEngine } from '../index';

describe('EngineStore (per-instance @preact/signals-core)', () => {
  it('isolates signals across concurrent engine instances and disposes cleanly', () => {
    const a = new ZenGridEngine<{ id: string; v: number }>({ instanceId: 'grid-a' });
    const b = new ZenGridEngine<{ id: string; v: number }>({ instanceId: 'grid-b' });

    const seenA: number[] = [];
    const seenB: number[] = [];
    a.store.effect(() => { seenA.push(a.store.pendingCount.value); });
    b.store.effect(() => { seenB.push(b.store.pendingCount.value); });

    a.dataPlane.setPage(0, [{ id: '1', v: 1 }]);
    a.propose([{ rowId: '1', field: 'v', proposedValue: 2 }], { origin: 'human', actor: 'u' });

    expect(a.store.pendingCount.value).toBe(1);
    expect(b.store.pendingCount.value).toBe(0);
    expect(seenA[seenA.length - 1]).toBe(1);
    expect(seenB).toEqual([0]);

    const prevLen = seenA.length;
    a.dispose();
    expect(a.store.isDisposed).toBe(true);
    expect(a.store.activeEffectCount).toBe(0);
    expect(() => a.store.effect(() => {})).toThrow();

    // Disposing A never affects B
    b.propose([{ rowId: '1', field: 'v', proposedValue: 9 }], { origin: 'human', actor: 'u' });
    expect(b.store.pendingCount.value).toBe(1);
    expect(seenA.length).toBe(prevLen);
    b.dispose();
  });
});
