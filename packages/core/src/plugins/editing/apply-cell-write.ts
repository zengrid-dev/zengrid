import type { ColumnDef } from '../../types';

/**
 * How the grid should repaint after a committed edit is written:
 * - `'cell'`: refresh just the edited cell (the common case).
 * - `'refresh'`: repaint visible cells — a `valueSetter` wrote sibling columns.
 * - `'skip'`: nothing changed (a `valueSetter` returned `false`).
 */
export type CellWriteMode = 'refresh' | 'cell' | 'skip';

export interface ApplyCellWriteParams {
  /** The source row to mutate (positional array). */
  rowData: any;
  /** The data-column index of the edited cell. */
  dataCol: number;
  /** The collector compares its private copy with the original after this call. */
  collectorChecksSiblings?: boolean;
  /** Translate sibling definition indices into source array slots. */
  slotForColumn?: (index: number) => number | null;
  /** The edited column (may carry a `valueSetter`). */
  column: ColumnDef | undefined;
  /** The value being committed (already run through any `valueParser`). */
  value: any;
  /** All column definitions, for resolving a sibling `field` → index. */
  columns: readonly ColumnDef[] | undefined;
  /** The cell's value before the edit (passed to `valueSetter`). */
  oldValue: any;
  /** Source row index (passed to `valueSetter`). */
  row: number;
}

/**
 * Write a committed edit into the row. When the column defines a `valueSetter`,
 * hand the save to it (which may mutate the row directly or write sibling columns
 * via the `setValue(field, value)` helper); otherwise do the default positional
 * write. Returns which repaint the caller should trigger. Pure aside from the
 * intended mutation of `rowData`.
 */
export function applyCellWrite(params: ApplyCellWriteParams): CellWriteMode {
  const { rowData, dataCol, column, value, columns, oldValue, row } = params;

  if (column?.valueSetter) {
    let touchedOthers = false;
    // Snapshot positional rows so a valueSetter that writes sibling fields
    // straight onto `params.data` (not via `setValue`) is still detected and
    // gets a full row repaint instead of a single-cell refresh.
    const before =
      !params.collectorChecksSiblings && Array.isArray(rowData) ? rowData.slice() : null;
    const setSibling = (field: string, v: any): void => {
      const idx = columns?.findIndex((c) => c?.field === field) ?? -1;
      if (idx < 0) return;
      const slot = params.slotForColumn ? params.slotForColumn(idx) : idx;
      if (slot === null) return;
      if (Array.isArray(rowData)) rowData[slot] = v;
      if (slot !== dataCol) touchedOthers = true;
    };
    const changed = column.valueSetter({
      row,
      field: column.field,
      newValue: value,
      oldValue,
      data: rowData,
      setValue: setSibling,
    });
    if (changed === false) return 'skip';
    if (touchedOthers) return 'refresh';
    if (before) {
      const len = Math.max(before.length, (rowData as any[]).length);
      for (let i = 0; i < len; i++) {
        if (i !== dataCol && !Object.is(before[i], (rowData as any[])[i])) return 'refresh';
      }
    }
    return 'cell';
  }

  if (Array.isArray(rowData)) {
    rowData[dataCol] = value;
  }
  return 'cell';
}
