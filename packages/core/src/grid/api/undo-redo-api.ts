import type { SlimGridContext } from '../grid-context';

/** Payload of the {@link UndoRedoApi.onChange} callback (mirrors `undo-redo:change`). */
export interface UndoRedoChange {
  /** Whether there is at least one command to undo. */
  canUndo: boolean;
  /** Whether there is at least one undone command to redo. */
  canRedo: boolean;
  /** Number of commands currently on the undo stack. */
  undoCount: number;
  /** Number of commands currently on the redo stack. */
  redoCount: number;
}

/**
 * Programmatic undo / redo of cell edits.
 *
 * The undo/redo plugin is installed by default and records every committed cell
 * edit (grouping rapid edits into a single step by default — see
 * `GridOptions.undoRedo`). This handle exposes that history to application code
 * so an edit can be reverted or replayed from a button, shortcut, or workflow —
 * mirroring `grid.sort` / `grid.filter` / `grid.editing`.
 *
 * When backed by `GridMutationService`, undo/redo replays by stable `RowId` and
 * field name so it remains accurate across sort, filter, and page reloads.
 * Otherwise, editing plugins record source coordinates into the fallback stack.
 */
export interface UndoRedoApi {
  /** Revert the most recent edit (or grouped batch of edits). No-op if empty. */
  undo(): void;
  /** Replay the most recently undone edit. No-op if the redo stack is empty. */
  redo(): void;
  /** Whether {@link undo} would do something. */
  canUndo(): boolean;
  /** Whether {@link redo} would do something. */
  canRedo(): boolean;
  /** Discard all recorded history (does not revert the current values). */
  clear(): void;
  /** Number of steps on the undo stack. */
  getUndoCount(): number;
  /** Number of steps on the redo stack. */
  getRedoCount(): number;
  /**
   * Subscribe to history changes (edit recorded, undo, redo, clear) — ideal for
   * enabling/disabling toolbar buttons. Returns an unsubscribe function.
   */
  onChange(cb: (change: UndoRedoChange) => void): () => void;
}

export function createUndoRedoApi(ctx: SlimGridContext): UndoRedoApi {
  function hasPlugin(): boolean {
    return ctx.pluginHost.has('undoRedo');
  }

  function call(method: string, ...args: unknown[]): unknown {
    const fn = ctx.gridApi.getMethod('undoRedo', method);
    return fn ? fn(...args) : undefined;
  }

  return {
    undo(): void {
      if (hasPlugin()) call('undo');
    },

    redo(): void {
      if (hasPlugin()) call('redo');
    },

    canUndo(): boolean {
      return hasPlugin() && call('canUndo') === true;
    },

    canRedo(): boolean {
      return hasPlugin() && call('canRedo') === true;
    },

    clear(): void {
      if (hasPlugin()) call('clear');
    },

    getUndoCount(): number {
      return hasPlugin() ? Number(call('getUndoCount') ?? 0) : 0;
    },

    getRedoCount(): number {
      return hasPlugin() ? Number(call('getRedoCount') ?? 0) : 0;
    },

    onChange(cb: (change: UndoRedoChange) => void): () => void {
      if (!hasPlugin()) return () => {};
      return ctx.events.on('undo-redo:change', cb as (data: UndoRedoChange) => void);
    },
  };
}
