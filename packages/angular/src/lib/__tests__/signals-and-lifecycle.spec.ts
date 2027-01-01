import type { GridPlugin, Zengrid } from '@zengrid/core';
import { ZenGridSignalController } from '../components/zen-grid-signals';
import {
  applySelectionRanges,
  installMissingGridPlugins,
} from '../components/zen-grid-lifecycle';

function makeSignal<T>(initial: T) {
  let value = initial;
  const listeners = new Set<(v: T) => void>();
  return {
    get value() {
      return value;
    },
    subscribe(fn: (v: T) => void): () => void {
      listeners.add(fn);
      fn(value);
      return () => {
        listeners.delete(fn);
      };
    },
    set(next: T) {
      value = next;
      for (const fn of listeners) fn(next);
    },
    listenerCount() {
      return listeners.size;
    },
  };
}

describe('ZenGridSignalController direct engine subscriptions', () => {
  it('subscribes directly to engine signals, updates live, and cleans up on disconnect/reset', () => {
    const canUndo = makeSignal(false);
    const canRedo = makeSignal(false);
    const pendingCount = makeSignal(1);
    const conflictCount = makeSignal(0);
    const errorCount = makeSignal(0);
    const dirtyRowCount = makeSignal(1);
    const isDirty = makeSignal(true);
    const revision = makeSignal(2);
    const rowCount = makeSignal(10);

    const grid = {
      signals: {
        canUndo,
        canRedo,
        pendingCount,
        conflictCount,
        errorCount,
        dirtyRowCount,
        isDirty,
        revision,
        rowCount,
      },
    } as unknown as Zengrid;

    const ctrl = new ZenGridSignalController();
    ctrl.connect(grid);

    expect(ctrl.pendingCount()).toBe(1);
    expect(ctrl.isDirty()).toBe(true);
    expect(ctrl.revision()).toBe(2);
    expect(ctrl.displayedRowCount()).toBe(10);

    // Push updates directly without emitting any grid event.
    pendingCount.set(4);
    conflictCount.set(2);
    errorCount.set(1);
    dirtyRowCount.set(3);
    canUndo.set(true);
    canRedo.set(true);
    revision.set(7);
    rowCount.set(25);

    expect(ctrl.pendingCount()).toBe(4);
    expect(ctrl.conflictCount()).toBe(2);
    expect(ctrl.errorCount()).toBe(1);
    expect(ctrl.dirtyRowCount()).toBe(3);
    expect(ctrl.canUndo()).toBe(true);
    expect(ctrl.canRedo()).toBe(true);
    expect(ctrl.revision()).toBe(7);
    expect(ctrl.displayedRowCount()).toBe(25);

    // Reconnecting is idempotent (no duplicate listeners).
    ctrl.connect(grid);
    expect(pendingCount.listenerCount()).toBe(1);
    expect(conflictCount.listenerCount()).toBe(1);

    // Disconnect removes all listeners and stops updates.
    ctrl.disconnect();
    expect(pendingCount.listenerCount()).toBe(0);
    expect(conflictCount.listenerCount()).toBe(0);

    pendingCount.set(99);
    expect(ctrl.pendingCount()).toBe(4);

    ctrl.reset();
    expect(ctrl.pendingCount()).toBe(0);
    expect(ctrl.isDirty()).toBe(false);
    expect(ctrl.revision()).toBe(0);
  });

  it('applySelectionRanges clears then selects ranges additively after the first', () => {
    const calls: unknown[][] = [];
    const grid = {
      selection: {
        clear: () => calls.push(['clear']),
        selectRange: (...args: unknown[]) => calls.push(['selectRange', ...args]),
      },
    } as unknown as Zengrid;

    applySelectionRanges(grid, [
      { startRow: 0, startCol: 0, endRow: 1, endCol: 2 },
      { startRow: 3, startCol: 1, endRow: 4, endCol: 3 },
    ]);

    expect(calls).toEqual([
      ['clear'],
      ['selectRange', 0, 0, 1, 2, false],
      ['selectRange', 3, 1, 4, 3, true],
    ]);
  });

  it('installMissingGridPlugins only installs unregistered plugins', () => {
    const installed = new Set<string>(['existing']);
    const added: string[] = [];
    const grid = {
      getPluginHost: () => ({ has: (name: string) => installed.has(name) }),
      usePlugin: (p: GridPlugin) => {
        installed.add(p.name);
        added.push(p.name);
      },
    } as unknown as Zengrid;

    installMissingGridPlugins(grid, [
      { name: 'existing', phase: 1, setup: () => undefined },
      { name: 'fresh', phase: 2, setup: () => undefined },
    ]);

    expect(added).toEqual(['fresh']);
  });
});
