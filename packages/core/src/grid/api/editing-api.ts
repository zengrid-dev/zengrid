import type { CellRef } from '../../types';
import type { RowValidator } from '../../editing/row-editor-manager';
import type { SlimGridContext } from '../grid-context';

/**
 * Programmatic control over cell editing.
 *
 * Interactive editing (double-click or Enter on the active cell) is wired
 * automatically by the editing plugin. This handle exposes the same lifecycle
 * to application code so an edit can be started, committed, or cancelled from a
 * button, shortcut, or workflow — mirroring `grid.sort` / `grid.filter`.
 *
 * Coordinates are view coordinates (the row/column as displayed), matching what
 * the interactive handlers use, so they follow the current sort/filter/column
 * order.
 */
export interface EditingApi {
  /**
   * Open the editor on a cell. No-op if the cell's column is `editable: false`
   * or an edit is already in progress. The editor is the column's `editor`
   * (string type or instance); when omitted, one is inferred from the value.
   *
   * Pass `initialValue` to seed the editor (type-to-edit): the editor opens with
   * that value and the caret at the end so typing appends.
   */
  startEdit(cell: CellRef, initialValue?: unknown): void;

  /** Commit the open editor's current value (as Enter/Tab/blur would). */
  commitEdit(): void;

  /** Discard the open editor and restore the original value (as Escape would). */
  cancelEdit(): void;

  /** The cell currently being edited, or `null` when not editing. */
  getActive(): CellRef | null;

  /** Whether an editor is currently open. */
  isEditing(): boolean;

  // --- Full-row editing (`editing.editType: 'fullRow'`) ---

  /**
   * Open editors across every editable cell in a row at once. `focusCol` (a view
   * column) receives focus, defaulting to the first editable cell. No-op unless
   * the grid is in `editType: 'fullRow'` mode, or a row is already editing.
   */
  startRowEdit(row: number, focusCol?: number): void;

  /**
   * Close the row currently being edited. Commits every editor together (as Enter
   * would); pass `true` to cancel and discard instead (as Escape would).
   */
  stopRowEdit(cancel?: boolean): void;

  /** Whether a full row is currently being edited. */
  isEditingRow(): boolean;

  /** The row index currently being edited, or `null`. */
  getEditingRow(): number | null;

  /**
   * Install (or clear with `null`) a row-level guard consulted before every
   * full-row commit. Return a string to block the commit with that message.
   */
  setRowValidator(validator: RowValidator | null): void;
}

export function createEditingApi(ctx: SlimGridContext): EditingApi {
  function hasEditingPlugin(): boolean {
    return ctx.pluginHost.has('editing');
  }

  function call(method: string, ...args: unknown[]): unknown {
    const fn = ctx.gridApi.getMethod('editing', method);
    return fn ? fn(...args) : undefined;
  }

  return {
    startEdit(cell: CellRef, initialValue?: unknown): void {
      if (!hasEditingPlugin()) return;
      call('startEdit', cell, initialValue);
    },

    commitEdit(): void {
      if (!hasEditingPlugin()) return;
      call('commitEdit');
    },

    cancelEdit(): void {
      if (!hasEditingPlugin()) return;
      call('cancelEdit');
    },

    getActive(): CellRef | null {
      if (!hasEditingPlugin()) return null;
      return (call('getActive') as CellRef | null) ?? null;
    },

    isEditing(): boolean {
      if (!hasEditingPlugin()) return false;
      return call('isEditing') === true;
    },

    startRowEdit(row: number, focusCol?: number): void {
      if (!hasEditingPlugin()) return;
      call('startRowEdit', row, focusCol);
    },

    stopRowEdit(cancel?: boolean): void {
      if (!hasEditingPlugin()) return;
      call('stopRowEdit', cancel);
    },

    isEditingRow(): boolean {
      if (!hasEditingPlugin()) return false;
      return call('isEditingRow') === true;
    },

    getEditingRow(): number | null {
      if (!hasEditingPlugin()) return null;
      return (call('getEditingRow') as number | null) ?? null;
    },

    setRowValidator(validator: RowValidator | null): void {
      if (!hasEditingPlugin()) return;
      call('setRowValidator', validator);
    },
  };
}
