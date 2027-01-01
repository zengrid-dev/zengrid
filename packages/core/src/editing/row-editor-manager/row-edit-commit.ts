import type { RowEditChange, RowEditSlot, RowEditorContext } from './row-editor-types';
import { markSlotInvalid } from './row-edit-dom';

/** How the commit pipeline closes the row when it finishes or bails out. */
export interface CommitRowCallbacks {
  /** Revert path: discard the whole row (emits edit:rowCancel + onEditEnd). */
  cancel: () => void;
  /** Committed path: destroy editors, listeners, and reset editing state. */
  teardown: () => void;
}

/** A slot staged for commit: its parsed value, or `skip` when the editor vetoed it. */
interface PreparedSlot {
  slot: RowEditSlot;
  newValue: any;
  skip: boolean;
}

/**
 * Pre-read each editor's value and run its column `valueParser`, so both the
 * editor-agnostic column `validator` and the eventual write see the parsed
 * value. A slot the editor vetoes via isCancelAfterEnd is marked `skip`: it is
 * neither validated nor written.
 */
function prepareSlots(ctx: RowEditorContext, row: number): PreparedSlot[] {
  return ctx.state.slots.map((slot) => {
    const raw = slot.editor.getValue();
    const skip = slot.editor.isCancelAfterEnd?.() === true;
    let newValue = raw;
    if (!skip && slot.column?.valueParser) {
      newValue = slot.column.valueParser({
        row: ctx.sourceCell?.({ row, col: slot.col }).row ?? row,
        field: slot.column.field,
        newValue: raw,
        oldValue: slot.originalValue,
        data: ctx.getRowData?.(row),
      });
    }
    return { slot, newValue, skip };
  });
}

/**
 * Per-cell validation: the editor's own isValid(), then the column-level,
 * editor-agnostic `validator` on the parsed value (parity with the single-cell
 * EditorManager, so a ColumnDef.validator is enforced here too).
 */
function collectInvalidSlots(
  ctx: RowEditorContext,
  prepared: PreparedSlot[],
  row: number
): Array<{ slot: RowEditSlot; message: string }> {
  const invalidSlots: Array<{ slot: RowEditSlot; message: string }> = [];
  for (const { slot, newValue, skip } of prepared) {
    if (skip) continue;

    const validation = slot.editor.isValid?.();
    const editorOk =
      validation === undefined ||
      validation === true ||
      (typeof validation === 'object' && validation.valid);
    if (!editorOk) {
      const message = (typeof validation === 'object' && validation.message) || 'Invalid value';
      invalidSlots.push({ slot, message });
      continue;
    }

    const column = slot.column;
    if (column?.validator) {
      const result = column.validator({
        value: newValue,
        oldValue: slot.originalValue,
        ...(ctx.sourceCell?.({ row, col: slot.col }) ?? { row, col: slot.col }),
        field: column.field,
        data: ctx.getRowData?.(row),
      });
      const columnOk =
        result === true ||
        result === undefined ||
        (typeof result === 'object' && result !== null && result.valid);
      if (!columnOk) {
        const message =
          typeof result === 'string'
            ? result
            : (typeof result === 'object' && result !== null && result.message) || 'Invalid value';
        invalidSlots.push({ slot, message });
      }
    }
  }
  return invalidSlots;
}

/**
 * Commit every editor in the row together. Returns `true` when the row closed
 * (committed or reverted), `false` when the commit was blocked (invalid cell or
 * a vetoing RowValidator) and the editors stay open.
 */
export function commitRow(ctx: RowEditorContext, cb: CommitRowCallbacks): boolean {
  if (ctx.state.editingRow === null) return true;
  const row = ctx.state.editingRow;

  const prepared = prepareSlots(ctx, row);
  const invalidSlots = collectInvalidSlots(ctx, prepared, row);

  if (invalidSlots.length && ctx.invalidEditMode === 'revert') {
    cb.cancel();
    return true;
  }
  if (invalidSlots.length && ctx.invalidEditMode !== 'commit') {
    // 'block': keep the row open, flag every invalid cell, focus the first.
    for (const { slot, message } of invalidSlots) markSlotInvalid(slot, message);
    invalidSlots[0].slot.editor.focus();
    return false;
  }

  // Row-level validator veto.
  const rowValidator = ctx.getRowValidator();
  if (rowValidator) {
    const values: Record<number, any> = {};
    for (const slot of ctx.state.slots) {
      const col = ctx.sourceCell?.({ row, col: slot.col }).col ?? slot.col;
      values[col] = slot.editor.getValue();
    }
    const verdict = rowValidator({
      row: ctx.sourceCell?.({ row, col: 0 }).row ?? row,
      values,
      rowData: ctx.getRowData?.(row),
    });
    if (verdict === false || typeof verdict === 'string') {
      const message = typeof verdict === 'string' ? verdict : 'Invalid row';
      // Surface the row-level message on the first editor.
      if (ctx.state.slots[0]) markSlotInvalid(ctx.state.slots[0], message);
      ctx.state.slots[0]?.editor.focus();
      return false;
    }
  }

  // Write each cell; collect the changes that actually differ.
  const changes: RowEditChange[] = [];
  const pending = prepared.filter(
    ({ skip, slot, newValue }) =>
      !skip && (!ctx.setValues || !Object.is(slot.originalValue, newValue))
  );
  const modes = ctx.setValues?.(
    row,
    pending.map(({ slot, newValue }) => ({ col: slot.col, value: newValue }))
  );
  for (const [i, { slot, newValue }] of pending.entries()) {
    // A `'skip'` outcome means the column's `valueSetter` rejected the write —
    // nothing was written, so no undo entry and no reported change.
    const writeMode = modes ? modes[i] : ctx.setValue(row, slot.col, newValue);
    if (writeMode === 'skip') continue;
    if (slot.originalValue !== newValue) {
      ctx.onCommit?.({ row, col: slot.col }, slot.originalValue, newValue);
      changes.push({
        col: ctx.sourceCell?.({ row, col: slot.col }).col ?? slot.col,
        field: slot.column?.field,
        oldValue: slot.originalValue,
        newValue,
      });
    }
  }

  ctx.events?.emit('edit:rowCommit', {
    row: ctx.sourceCell?.({ row, col: 0 }).row ?? row,
    changes,
  });
  cb.teardown();
  // teardown clears the slots, so the reported anchor col falls back to 0.
  ctx.onEditEnd?.({ row, col: ctx.state.slots[0]?.col ?? 0 }, false);
  return true;
}
