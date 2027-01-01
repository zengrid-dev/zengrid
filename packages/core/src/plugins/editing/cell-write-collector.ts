import type { ColumnDef } from '../../types';
import type { GridMutationService } from '../../grid/mutation-contract.types';
export { toEngineMutations } from './engine-writes';
import { applyCellWrite, type CellWriteMode } from './apply-cell-write';

export interface CollectedCellWrite {
  readonly dataCol: number;
  readonly slot?: number;
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
}

export interface CollectCellWritesParams {
  rowData: unknown;
  dataCol: number;
  column: ColumnDef | undefined;
  value: unknown;
  columns: readonly ColumnDef[] | undefined;
  oldValue: unknown;
  sourceRow: number;
  /** When true, caller backing data is never mutated (staged/server mode). */
  staged: boolean;
  bindings?: GridMutationService['coords']['columnBindings'];
  resolveField?: (col: number) => string;
}

export interface CollectCellWritesResult {
  readonly mode: CellWriteMode;
  readonly writes: readonly CollectedCellWrite[];
  /** Apply the captured writes into a legacy positional array row. */
  commitToArray(): void;
}

/** Preserve array length and caller-private data without walking huge gaps. */
export function copyEditRow(row: unknown[], mapped?: readonly number[]): unknown[] {
  if (!mapped || row.length <= mapped.length * 2) return row.slice();
  const copy: unknown[] = [];
  copy.length = row.length;
  for (const key of Object.keys(row)) {
    const i = Number(key);
    if (Number.isInteger(i) && i >= 0 && i < row.length && String(i) === key) copy[i] = row[i];
  }
  return copy;
}

function fieldForCol(
  col: number,
  columns: readonly ColumnDef[] | undefined,
  resolveField?: (c: number) => string
): string {
  return columns?.[col]?.field ?? resolveField?.(col) ?? String(col);
}

/**
 * Shared cell write collector built directly on top of `applyCellWrite`.
 * Preserves valueSetter veto (`'skip'`), sibling mutations (via `setValue` or
 * direct mutation of `params.data`), and avoids mutating caller data until
 * `commitToArray()` is called (never called in staged/server mode).
 */
export function collectCellWrites(params: CollectCellWritesParams): CollectCellWritesResult {
  const { rowData, dataCol, column, value, columns, oldValue, sourceRow, staged, resolveField } =
    params;

  const isArray = Array.isArray(rowData);
  const bindings = params.bindings;
  const sourceSlot = bindings ? bindings.slot(dataCol) : dataCol;
  if (sourceSlot === null) return { mode: 'skip', writes: [], commitToArray: () => {} };
  const primaryField = fieldForCol(dataCol, columns, resolveField);
  if (isArray && !column?.valueSetter) {
    return {
      mode: 'cell',
      writes: [
        {
          dataCol,
          slot: sourceSlot,
          field: primaryField,
          oldValue: rowData[sourceSlot],
          newValue: value,
        },
      ],
      commitToArray() {
        if (!staged) rowData[sourceSlot] = value;
      },
    };
  }
  const isObject = typeof rowData === 'object' && rowData !== null && !isArray;
  const workingRow = isArray
    ? copyEditRow(rowData, bindings?.storedSlots)
    : isObject
      ? { ...(rowData as Record<string, unknown>) }
      : rowData;

  const beforeArray = isArray ? rowData : null;
  const beforeObject = isObject ? { ...(rowData as Record<string, unknown>) } : null;

  // Capture explicit object-row sibling writes if valueSetter calls setValue.
  let wrappedColumn = column;
  const setterFields = new Map<number, unknown>();
  if (column?.valueSetter) {
    wrappedColumn = {
      ...column,
      valueSetter: (p) => {
        const result = column.valueSetter!({
          ...p,
          setValue: (field: string, v: unknown) => {
            const idx = columns?.findIndex((c) => c?.field === field) ?? -1;
            if (idx >= 0) setterFields.set(idx, v);
            p.setValue(field, v);
          },
        });
        return result;
      },
    };
  }

  let mode = applyCellWrite({
    collectorChecksSiblings: true,
    rowData: workingRow,
    dataCol: isArray ? sourceSlot : dataCol,
    slotForColumn: isArray && bindings ? (i) => bindings.slot(i) : undefined,
    column: wrappedColumn,
    value,
    columns,
    oldValue,
    row: sourceRow,
  });

  if (mode === 'skip') {
    return { mode: 'skip', writes: [], commitToArray: () => {} };
  }

  const writes: CollectedCellWrite[] = [];
  if (isArray && beforeArray) {
    const working = workingRow as unknown[];
    const slots = bindings?.storedSlots;
    const len = slots?.length ?? Math.max(beforeArray.length, working.length, sourceSlot + 1);
    for (let i = 0; i < len; i++) {
      const slot = slots ? slots[i] : i;
      const logical = bindings ? bindings.column(slot) : slot;
      if (logical === undefined) continue;
      const prev = beforeArray[slot];
      const next = working[slot];
      if (slot !== sourceSlot && !Object.is(prev, next)) mode = 'refresh';
      if (slot === sourceSlot || !Object.is(prev, next) || setterFields.has(logical)) {
        writes.push({
          dataCol: logical,
          slot,
          field: fieldForCol(logical, columns, resolveField),
          oldValue: prev,
          newValue: next,
        });
      }
    }
  } else {
    writes.push({
      dataCol,
      field: primaryField,
      oldValue,
      newValue:
        isObject && beforeObject && primaryField in (workingRow as Record<string, unknown>)
          ? (workingRow as Record<string, unknown>)[primaryField]
          : value,
    });
    for (const [idx, v] of setterFields) {
      if (idx === dataCol || bindings?.slot(idx) === null) continue;
      const f = fieldForCol(idx, columns, resolveField);
      writes.push({
        dataCol: idx,
        field: f,
        oldValue: beforeObject ? beforeObject[f] : undefined,
        newValue: v,
      });
    }
    if (isObject && beforeObject) {
      const working = workingRow as Record<string, unknown>;
      const colCount = columns?.length ?? 0;
      for (let i = 0; i < colCount; i++) {
        if (i === dataCol || setterFields.has(i) || bindings?.slot(i) === null) continue;
        const f = fieldForCol(i, columns, resolveField);
        if (!Object.is(beforeObject[f], working[f])) {
          writes.push({ dataCol: i, field: f, oldValue: beforeObject[f], newValue: working[f] });
        }
      }
    }
  }

  return {
    mode,
    writes,
    commitToArray: () => {
      if (staged || !isArray) return;
      const target = rowData as unknown[];
      for (const w of writes) {
        target[w.slot ?? w.dataCol] = w.newValue;
      }
    },
  };
}
