import type { CellRef } from '../../types';
import type { RowEditSlot } from '../row-editor-manager/row-editor-types';
import { markSlotInvalid } from '../row-editor-manager/row-edit-dom';
import type { EditorManagerOptions } from './editor-manager-options';

/** Prepare and validate before writing. The manager owns teardown for every outcome. */
export function commitCell(
  options: EditorManagerOptions,
  slot: RowEditSlot,
  cell: CellRef
): 'cancel' | 'blocked' | 'committed' {
  const { editor, originalValue: oldValue } = slot;
  const { invalidEditMode, events } = options;
  const source = options.sourceCell?.(cell) ?? cell;
  function invalid(message: string): 'cancel' | 'blocked' {
    if (invalidEditMode === 'revert') return 'cancel';
    markSlotInvalid(slot, message);
    return 'blocked';
  }

  const validation = editor.isValid?.();
  const valid =
    validation === undefined ||
    validation === true ||
    (typeof validation === 'object' && validation.valid);
  if (!valid && invalidEditMode !== 'commit') {
    return invalid((typeof validation === 'object' && validation.message) || 'Invalid value');
  }

  let newValue = editor.getValue();
  if (editor.isCancelAfterEnd?.()) return 'cancel';
  const column = options.getColumn?.(cell.col);
  if (column?.valueParser) {
    newValue = column.valueParser({
      row: source.row,
      field: column.field,
      newValue,
      oldValue,
      data: options.getRowData?.(cell.row),
    });
  }

  let columnValid = true;
  if (column?.validator) {
    const result = column.validator({
      value: newValue,
      oldValue,
      ...source,
      field: column.field,
      data: options.getRowData?.(cell.row),
    });
    columnValid =
      result === true ||
      result === undefined ||
      (typeof result === 'object' && result !== null && result.valid);
    if (!columnValid && invalidEditMode !== 'commit') {
      return invalid(typeof result === 'string' ? result : result?.message || 'Invalid value');
    }
  }

  const mode = options.setValue(cell.row, cell.col, newValue);
  if (mode === 'skip') {
    events?.emit('edit:end', { cell: source, value: oldValue, cancelled: false });
    return 'committed';
  }
  if (!valid || !columnValid) {
    options.getCellElement(cell.row, cell.col)?.classList.add('zg-cell-invalid');
  }
  if (oldValue !== newValue) options.onCommit?.(cell, oldValue, newValue);
  events?.emit('edit:commit', { cell: source, oldValue, newValue });
  events?.emit('edit:end', { cell: source, value: newValue, cancelled: false });
  return 'committed';
}
