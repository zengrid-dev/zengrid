import type { CellEditor } from '../cell-editor.interface';
import type {
  RowEditorContext,
  RowEditorManagerOptions,
  RowValidator,
} from './row-editor-types';
import { createDefaultEditorRegistry } from './row-editor-registry';
import { positionSlot, isCellInVisibleViewport } from './row-edit-positioning';
import { handleClickOutside } from './row-edit-click-outside';
import { cancelRowEdit, commitCurrentRow, startRowEdit } from './row-edit-lifecycle';

// Public types live in row-editor-types; re-exported here so the directory's
// index (and every external import) is unchanged.
export type { RowEditorManagerOptions, RowEditChange, RowValidator } from './row-editor-types';

/**
 * RowEditorManager — the full-row editing engine (`editType: 'fullRow'`).
 *
 * Where {@link EditorManager} owns a single cell, this opens an editor over
 * **every editable cell in one row** at once and commits or cancels them
 * together:
 * - Enter commits the whole row, Escape cancels it, Tab moves between the row's
 *   editors (wrapping), and a click outside the row commits (unless
 *   `stopEditingWhenCellsLoseFocus` is false).
 * - On commit each editor is validated; in `'block'` mode a single invalid cell
 *   keeps the whole row open. An optional {@link RowValidator} adds a row-level
 *   veto on top.
 * - Values are written through the same per-cell `setValue` (so `valueSetter` /
 *   `valueParser` still apply) and `onCommit` fires per changed cell for undo.
 *
 * It reuses the plugin's cell callbacks verbatim, so it stays decoupled from the
 * grid internals exactly like the single-cell manager. The mechanics live in
 * focused sibling modules (lifecycle, commit, positioning, registry); this
 * class is the orchestrator that wires them together.
 */
export class RowEditorManager {
  private ctx: RowEditorContext;
  private rowValidator: RowValidator | null = null;

  constructor(options: RowEditorManagerOptions) {
    this.ctx = {
      ...options,
      headerHeight: options.headerHeight ?? 40,
      invalidEditMode: options.invalidEditMode ?? 'block',
      stopEditingWhenCellsLoseFocus: options.stopEditingWhenCellsLoseFocus ?? true,
      editors: createDefaultEditorRegistry(),
      editorPopups: new Set<HTMLElement>(),
      state: { editingRow: null, slots: [], positionRafId: null },
      getRowValidator: () => this.rowValidator,
      boundKeyDown: (event: KeyboardEvent) => this.handleKeyDown(event),
      boundClickOutside: (event: MouseEvent) => handleClickOutside(this.ctx, event),
    };
  }

  /** Register a custom editor type (mirrors {@link EditorManager.registerEditor}). */
  registerEditor(type: string, editorClass: new () => CellEditor): void {
    this.ctx.editors.set(type, editorClass);
  }

  /** Install (or clear with `null`) the row-level commit guard. */
  setRowValidator(validator: RowValidator | null): void {
    this.rowValidator = validator;
  }

  isEditing(): boolean {
    return this.ctx.state.editingRow !== null;
  }

  getEditingRow(): number | null {
    return this.ctx.state.editingRow;
  }

  /**
   * Start editing an entire row. Opens an editor over each of the row's editable
   * cells and focuses `focusCol` (or the first). If another row is being edited,
   * it is committed first; a blocked commit aborts the switch.
   */
  startRowEdit(row: number, focusCol?: number, initialValue?: any): void {
    startRowEdit(this.ctx, row, focusCol, initialValue);
  }

  /**
   * Commit every editor in the row together. Returns `true` when the row closed
   * (committed or reverted), `false` when the commit was blocked (invalid cell or
   * a vetoing {@link RowValidator}) and the editors stay open.
   */
  commitRowEdit(): boolean {
    return commitCurrentRow(this.ctx);
  }

  /** Cancel the whole row — discard every editor without writing. */
  cancelRowEdit(): void {
    cancelRowEdit(this.ctx);
  }

  /** Reposition every open editor (used on scroll / resize). */
  updateEditorPosition(): void {
    const { state, container, scrollContainer } = this.ctx;
    if (state.editingRow === null || state.positionRafId !== null) return;
    const row = state.editingRow;
    state.positionRafId = requestAnimationFrame(() => {
      state.positionRafId = null;
      if (state.editingRow === null) return;
      const anchor = this.ctx.getCellElement(row, state.slots[0]?.col ?? 0);
      // If the row scrolled fully out of view, cancel rather than leave detached
      // editors floating.
      if (!anchor || !isCellInVisibleViewport(anchor, container, scrollContainer)) {
        cancelRowEdit(this.ctx);
        return;
      }
      for (const slot of state.slots) {
        const el = this.ctx.getCellElement(row, slot.col);
        if (el) positionSlot(slot, el, container, scrollContainer, this.ctx.headerHeight);
      }
    });
  }

  private handleKeyDown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Enter':
        if (!event.shiftKey) {
          event.preventDefault();
          this.commitRowEdit();
        }
        break;
      case 'Escape':
        event.preventDefault();
        this.cancelRowEdit();
        break;
      case 'Tab': {
        event.preventDefault();
        this.moveFocus(event.shiftKey ? -1 : 1, event.target as HTMLElement);
        break;
      }
    }
  }

  /** Move focus to the next/previous editor in the row, wrapping. */
  private moveFocus(delta: number, from: HTMLElement): void {
    const { slots } = this.ctx.state;
    if (slots.length < 2) return;
    const idx = slots.findIndex((s) => s.container.contains(from));
    if (idx === -1) return;
    const next = (idx + delta + slots.length) % slots.length;
    slots[next].editor.focus();
  }

  destroy(): void {
    if (this.isEditing()) this.cancelRowEdit();
    this.ctx.editors.clear();
    this.rowValidator = null;
  }
}
