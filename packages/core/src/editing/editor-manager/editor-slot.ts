import type { CellEditor, EditorParams } from '../cell-editor.interface';
import type { CellRef } from '../../types';
import type { EditorManagerOptions } from './editor-manager-options';
import type { RowEditSlot } from '../row-editor-manager/row-editor-types';
import { resolveEditor } from '../row-editor-manager/row-editor-registry';
import { positionSlot } from '../row-editor-manager/row-edit-positioning';

export interface EditorSlotContext extends EditorManagerOptions {
  headerHeight: number;
  editors: Map<string, new () => CellEditor>;
  editorPopups: Set<HTMLElement>;
  boundKeyDown: (event: KeyboardEvent) => void;
}

export function destroySlot(slot: RowEditSlot, onKeyDown: (event: KeyboardEvent) => void): void {
  if (slot.popupFrame !== undefined) cancelAnimationFrame(slot.popupFrame);
  slot.container.removeEventListener('keydown', onKeyDown);
  slot.editor.destroy();
  slot.container.remove();
}

/** Open one cell's editor and return its slot, or `null` if it declined. */
export function openSlot(
  ctx: EditorSlotContext,
  row: number,
  col: number,
  initialValue: unknown,
  onComplete: NonNullable<EditorParams['onComplete']>,
  fullRow: boolean
): RowEditSlot | null {
  const column = ctx.getColumn?.(col);
  if (column?.editable === false) return null;
  const cellElement = ctx.getCellElement(row, col);
  if (!cellElement) return null;

  const currentValue = ctx.getValue(row, col);
  const editorContainer = document.createElement('div');
  editorContainer.className = 'zg-editor-container';
  if (fullRow) editorContainer.classList.add('zg-row-editor-cell');
  editorContainer.style.cssText = 'position: absolute; z-index: 10002; overflow: visible;';

  const editor = resolveEditor(ctx.editors, column, currentValue);
  const isPopup =
    column?.editorPopup === true || (column?.editorPopup !== false && editor.isPopup?.() === true);
  const popupPosition: 'over' | 'under' =
    column?.editorPopupPosition ?? editor.getPopupPosition?.() ?? 'over';
  if (isPopup) editorContainer.classList.add('zg-editor-container--popup');

  const cell: CellRef = { row, col };
  const params: EditorParams = {
    cell,
    column,
    rowData: ctx.getRowData?.(row),
    onComplete,
    onChange: () => {},
    options: column?.editorOptions || {},
    registerPopup: (el: HTMLElement) => ctx.editorPopups.add(el),
    unregisterPopup: (el: HTMLElement) => ctx.editorPopups.delete(el),
    scrollContainer: ctx.scrollContainer,
    initialSelection: initialValue !== undefined ? 'end' : 'all',
    stopEditingOnBlur: !fullRow && ctx.stopEditingWhenCellsLoseFocus !== false,
  };

  const slot: RowEditSlot = {
    col,
    column,
    editor,
    container: editorContainer,
    originalValue: currentValue,
    isPopup,
    popupPosition,
  };

  positionSlot(slot, cellElement, ctx.container, ctx.scrollContainer, ctx.headerHeight);
  const valueToEdit = initialValue !== undefined ? initialValue : currentValue;
  editor.init(editorContainer, valueToEdit, params);

  if (editor.isCancelBeforeStart?.()) {
    destroySlot(slot, ctx.boundKeyDown);
    return null;
  }

  ctx.container.appendChild(editorContainer);
  if (isPopup) {
    slot.popupFrame = requestAnimationFrame(() => {
      slot.popupFrame = undefined;
      const el = ctx.getCellElement(row, col);
      if (el) positionSlot(slot, el, ctx.container, ctx.scrollContainer, ctx.headerHeight);
    });
  }
  editorContainer.addEventListener('keydown', ctx.boundKeyDown);
  return slot;
}
