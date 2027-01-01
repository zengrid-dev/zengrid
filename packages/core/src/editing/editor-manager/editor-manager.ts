import type { CellEditor } from '../cell-editor.interface';
import type { CellRef } from '../../types';
import type { EditorManagerOptions } from './editor-manager-options';
import type { RowEditSlot } from '../row-editor-manager/row-editor-types';
import { createDefaultEditorRegistry } from '../row-editor-manager/row-editor-registry';
import { isCellInVisibleViewport, positionSlot } from '../row-editor-manager/row-edit-positioning';
import { destroySlot, openSlot, type EditorSlotContext } from './editor-slot';
import { commitCell } from './commit-cell';

export type { EditorManagerOptions } from './editor-manager-options';

/**
 * EditorManager - Manages cell editing lifecycle
 *
 * Coordinates the editing process:
 * - Creates and destroys editor instances
 * - Handles edit start/end events
 * - Validates and commits changes
 * - Manages keyboard shortcuts (Enter, Escape)
 *
 * @example
 * ```typescript
 * const editorManager = new EditorManager({
 *   container: gridElement,
 *   getValue: (row, col) => data[row][col],
 *   setValue: (row, col, value) => { data[row][col] = value; },
 *   getCellElement: (row, col) => document.getElementById(`cell-${row}-${col}`),
 * });
 *
 * // Start editing
 * editorManager.startEdit({ row: 0, col: 0 });
 *
 * // Cancel editing
 * editorManager.cancelEdit();
 * ```
 */
export class EditorManager {
  private readonly ctx: EditorSlotContext;
  private active: { cell: CellRef; slot: RowEditSlot } | null = null;
  private clickTimer?: ReturnType<typeof setTimeout>;
  private frame?: number;

  constructor(options: EditorManagerOptions) {
    this.ctx = {
      ...options,
      headerHeight: options.headerHeight ?? 40,
      editors: createDefaultEditorRegistry(),
      editorPopups: new Set(),
      boundKeyDown: (event) => this.handleEditorKeyDown(event),
    };
  }

  private get currentEditor(): CellEditor | undefined {
    return this.active?.slot.editor;
  }

  registerEditor(type: string, editorClass: new () => CellEditor): void {
    this.ctx.editors.set(type, editorClass);
  }

  startEdit(cell: CellRef, initialValue?: unknown): void {
    const { row, col } = cell;
    if (this.active?.cell.row === row && this.active.cell.col === col) return;
    if (this.active) this.cancelEdit();
    const slot = openSlot(
      this.ctx,
      row,
      col,
      initialValue,
      (_value, cancelled) => {
        if (cancelled) this.cancelEdit();
        else this.commitEdit();
      },
      false
    );
    if (!slot) {
      this.ctx.editorPopups.clear();
      return;
    }
    this.active = { cell, slot };
    // Ignore the opening click, and release the delayed registration on teardown.
    this.clickTimer = setTimeout(() => {
      this.clickTimer = undefined;
      document.addEventListener('mousedown', this.handleClickOutside);
    }, 100);
    this.ctx.events?.emit('edit:start', {
      cell: this.ctx.sourceCell?.(cell) ?? cell,
      value: slot.originalValue,
    });
    this.ctx.onEditStart?.(cell);
  }

  commitEdit(): void {
    if (!this.active) return;
    const { cell, slot } = this.active;
    const outcome = commitCell(this.ctx, slot, cell);
    if (outcome === 'cancel') this.cancelEdit();
    if (outcome === 'committed') this.endEdit(false);
  }

  cancelEdit(): void {
    if (!this.active) return;
    const { cell, slot } = this.active;
    const payload = { cell: this.ctx.sourceCell?.(cell) ?? cell, value: slot.originalValue };
    this.ctx.events?.emit('edit:cancel', payload);
    this.ctx.events?.emit('edit:end', { ...payload, cancelled: true });
    this.endEdit(true);
  }

  private endEdit(cancelled: boolean): void {
    if (!this.active) return;
    const { cell, slot } = this.active;
    this.active = null;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    clearTimeout(this.clickTimer);
    this.clickTimer = undefined;
    document.removeEventListener('mousedown', this.handleClickOutside);
    destroySlot(slot, this.ctx.boundKeyDown);
    this.ctx.editorPopups.clear();
    this.ctx.onEditEnd?.(cell, cancelled);
  }

  getEditingCell(): CellRef | null {
    return this.active ? { ...this.active.cell } : null;
  }

  isEditing(): boolean {
    return !!this.currentEditor;
  }

  updateEditorPosition(): void {
    if (!this.active || this.frame !== undefined) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      if (!this.active) return;
      const { cell, slot } = this.active;
      const { container, scrollContainer, headerHeight } = this.ctx;
      const el = this.ctx.getCellElement(cell.row, cell.col);
      if (!el || !isCellInVisibleViewport(el, container, scrollContainer)) {
        this.cancelEdit();
        return;
      }
      positionSlot(slot, el, container, scrollContainer, headerHeight);
    });
  }

  private readonly handleClickOutside = (event: MouseEvent) => {
    if (!this.active || this.ctx.stopEditingWhenCellsLoseFocus === false) return;
    const target = event.target;
    if (!(target instanceof Element) || this.active.slot.container.contains(target)) return;
    for (const popup of this.ctx.editorPopups) {
      if (popup.contains(target)) return;
    }
    if (target.closest('.vanilla-calendar-wrapper,.date-range-calendar-wrapper,.vanilla-calendar'))
      return;
    this.commitEdit();
  };

  registerEditorPopup(element: HTMLElement): void {
    this.ctx.editorPopups.add(element);
  }

  unregisterEditorPopup(element: HTMLElement): void {
    this.ctx.editorPopups.delete(element);
  }

  private handleEditorKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelEdit();
    } else if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
      event.preventDefault();
      this.commitEdit();
    }
  }

  destroy(): void {
    this.cancelEdit();
    this.ctx.editors.clear();
  }
}
