import type { CellRef } from '../../types';
import type { RowEditorContext } from './row-editor-types';
import { openSlot, destroySlot } from '../editor-manager/editor-slot';
import { commitRow } from './row-edit-commit';

/**
 * Register the click-outside listener. Delayed so the click that opened the
 * row doesn't immediately close it.
 */
function scheduleClickOutside(ctx: RowEditorContext): void {
  ctx.state.clickTimer = setTimeout(() => {
    ctx.state.clickTimer = undefined;
    document.addEventListener('mousedown', ctx.boundClickOutside);
  }, 100);
}

/** Commit the open row, wired with the lifecycle's own cancel/teardown. */
export function commitCurrentRow(ctx: RowEditorContext): boolean {
  return commitRow(ctx, {
    cancel: () => cancelRowEdit(ctx),
    teardown: () => teardownRow(ctx),
  });
}

/**
 * Start editing an entire row. Opens an editor over each of the row's editable
 * cells and focuses `focusCol` (or the first). If another row is being edited,
 * it is committed first; a blocked commit aborts the switch.
 */
export function startRowEdit(
  ctx: RowEditorContext,
  row: number,
  focusCol?: number,
  initialValue?: any
): void {
  if (ctx.state.editingRow === row) {
    focusSlot(ctx, focusCol);
    return;
  }
  if (ctx.state.editingRow !== null) {
    // Commit the row in progress; if it can't commit (invalid), stay put.
    if (!commitCurrentRow(ctx)) return;
  }

  const cols = ctx.getEditableColumns(row);
  if (!cols.length) return;

  ctx.state.editingRow = row;
  ctx.state.slots = [];

  for (const col of cols) {
    const slot = openSlot(
      ctx,
      row,
      col,
      col === focusCol ? initialValue : undefined,
      (_value, cancelled) => {
        if (cancelled) cancelRowEdit(ctx);
        else commitCurrentRow(ctx);
      },
      true
    );
    if (slot) ctx.state.slots.push(slot);
  }

  if (!ctx.state.slots.length) {
    ctx.state.editingRow = null;
    return;
  }

  scheduleClickOutside(ctx);

  const firstCell: CellRef = { row, col: ctx.state.slots[0].col };
  const cells = ctx.state.slots.map(({ col }) => ctx.sourceCell?.({ row, col }) ?? { row, col });
  ctx.events?.emit('edit:rowStart', { row: cells[0].row, cols: cells.map((c) => c.col) });
  ctx.onEditStart?.(firstCell);

  focusSlot(ctx, focusCol);
}

/** Cancel the whole row — discard every editor without writing. */
export function cancelRowEdit(ctx: RowEditorContext): void {
  if (ctx.state.editingRow === null) return;
  const row = ctx.state.editingRow;
  ctx.events?.emit('edit:rowCancel', { row: ctx.sourceCell?.({ row, col: 0 }).row ?? row });
  const firstCol = ctx.state.slots[0]?.col ?? 0;
  teardownRow(ctx);
  ctx.onEditEnd?.({ row, col: firstCol }, true);
}

/** Destroy every open editor, detach listeners, and reset editing state. */
export function teardownRow(ctx: RowEditorContext): void {
  if (ctx.state.positionRafId !== null) {
    cancelAnimationFrame(ctx.state.positionRafId);
    ctx.state.positionRafId = null;
  }
  for (const slot of ctx.state.slots) {
    destroySlot(slot, ctx.boundKeyDown);
  }
  ctx.state.slots = [];
  ctx.editorPopups.clear();
  clearTimeout(ctx.state.clickTimer);
  ctx.state.clickTimer = undefined;
  document.removeEventListener('mousedown', ctx.boundClickOutside);
  ctx.state.editingRow = null;
}

/** Focus the editor for `col`, or the row's first editor when omitted. */
export function focusSlot(ctx: RowEditorContext, col?: number): void {
  const slot =
    (col !== undefined ? ctx.state.slots.find((s) => s.col === col) : undefined) ??
    ctx.state.slots[0];
  slot?.editor.focus();
}
