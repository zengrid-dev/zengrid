import { UndoRedoManager } from '../undo-redo-manager';
import { EventEmitter } from '../../../events/event-emitter';
import type { GridEvents } from '../../../events/grid-events';

describe('UndoRedoManager correctness & SSR invariants', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('flushes pending grouped edit before recordFilterChange, recordSortChange, recordCustomCommand, and redo', () => {
    jest.useFakeTimers();
    const events = new EventEmitter<GridEvents>();
    const changes: Array<{ canUndo: boolean; canRedo: boolean; undoCount: number; redoCount: number }> = [];
    events.on('undo-redo:change', (c) => changes.push(c));

    const mgr = new UndoRedoManager({ events, groupingTimeWindow: 1000 });
    const log: string[] = [];

    mgr.recordCellEdit(0, 0, 'a', 'b', (_r, _c, v) => log.push(`cell:${v}`));
    // undoCount must immediately reflect the pending batch
    expect(mgr.canUndo()).toBe(true);
    expect(mgr.getUndoCount()).toBe(1);
    expect(changes.length).toBeGreaterThanOrEqual(1);
    expect(changes[changes.length - 1].undoCount).toBe(1);

    // Filter change must flush the pending cell edit first so order is [cell, filter]
    mgr.recordFilterChange([], ['f1'], (f) => log.push(`filter:${f.join(',')}`));
    expect(mgr.getUndoCount()).toBe(2);

    // Undo should revert filter FIRST, then cell edit
    expect(mgr.undo()).toBe(true);
    expect(log[log.length - 1]).toBe('filter:');
    expect(mgr.undo()).toBe(true);
    expect(log[log.length - 1]).toBe('cell:a');

    // Now test flushing before redo: record a new grouped edit, then undo & redo
    mgr.recordSortChange([], ['s1'], (s) => log.push(`sort:${s.join(',')}`));
    expect(mgr.undo()).toBe(true);
    expect(mgr.canRedo()).toBe(true);

    // A pending cell edit inside grouping window before redo must flush & clear redo stack
    mgr.recordCellEdit(1, 0, 'x', 'y', (_r, _c, v) => log.push(`cell2:${v}`));
    expect(mgr.redo()).toBe(false);
    expect(mgr.canRedo()).toBe(false);

    // Custom command also flushes pending cell edit in order
    mgr.recordCellEdit(2, 0, 'p', 'q', (_r, _c, v) => log.push(`cell3:${v}`));
    mgr.recordCustomCommand(
      'custom',
      () => log.push('custom:do'),
      () => log.push('custom:undo')
    );
    expect(mgr.undo()).toBe(true);
    expect(log[log.length - 1]).toBe('custom:undo');
    expect(mgr.undo()).toBe(true);
    expect(log[log.length - 1]).toBe('cell3:p');
    mgr.destroy();
  });

  it('uses each edit own setValue callback when flushing a grouped batch', () => {
    jest.useFakeTimers();
    const mgr = new UndoRedoManager({ groupingTimeWindow: 1000 });
    const callsA: string[] = [];
    const callsB: string[] = [];

    mgr.recordCellEdit(0, 0, 'a0', 'a1', (_r, _c, v) => callsA.push(String(v)));
    mgr.recordCellEdit(1, 0, 'b0', 'b1', (_r, _c, v) => callsB.push(String(v)));

    expect(mgr.undo()).toBe(true);
    expect(callsB).toEqual(['b0']);
    expect(callsA).toEqual(['a0']);
    mgr.destroy();
  });

  it('does not touch window timers when window is undefined (SSR safety)', () => {
    const originalWindow = (globalThis as any).window;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;
    const setSpy = jest.spyOn(globalThis, 'setTimeout');
    const clearSpy = jest.spyOn(globalThis, 'clearTimeout');
    try {
      delete (globalThis as any).window;
      const mgr = new UndoRedoManager({ groupingTimeWindow: 500 });
      expect(() => {
        mgr.recordCellEdit(0, 0, 'old', 'new', () => {});
        mgr.clear();
      }).not.toThrow();
      expect(setSpy).toHaveBeenCalled();
      expect(clearSpy).toHaveBeenCalled();
    } finally {
      (globalThis as any).window = originalWindow;
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
    }
  });
});
