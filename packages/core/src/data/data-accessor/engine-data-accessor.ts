import type { DataRow, RowId, RowVersion, ZenGridEngine } from '@zengrid/engine';
import { rebindSnapshots } from './rebind-snapshots';
import { ColumnBindings } from './column-bindings';
import type { ColumnDef } from '../../types/column';
import type { DataAccessor } from './data-accessor.interface';

import {
  isObjectRow,
  isRowIdValue,
  type EngineDataAccessorOptions,
  type GridRowInput,
} from './engine-row';
export type { EngineDataAccessorOptions, GridRowInput } from './engine-row';

/**
 * Engine-backed DataAccessor supporting conventional 2D array rows, object rows,
 * composite RowIds, and sparse/remote paged rows without eager cloning or indexing.
 */
export class EngineDataAccessor implements DataAccessor<unknown> {
  private readonly engine: ZenGridEngine;
  private bindings: ColumnBindings;
  private configuredColCount: number;
  private sourceRows: ReadonlyArray<GridRowInput> | null = null;
  private readonly getRowIdFn?: (row: GridRowInput, rowIndex: number) => RowId;
  private readonly getRowVersionFn?: (row: GridRowInput) => RowVersion | undefined;
  private readonly hasPatchesFn: () => boolean;

  constructor(options: EngineDataAccessorOptions) {
    this.engine = options.engine;
    this.bindings = new ColumnBindings(options.columns ?? []);
    this.configuredColCount = options.colCount ?? this.bindings.columns.length;
    this.getRowIdFn = options.getRowId;
    this.getRowVersionFn = options.getRowVersion;
    this.hasPatchesFn = options.hasPatches ?? (() => this.engine.store.changes.peek().length > 0);
  }

  get columnBindings(): ColumnBindings {
    return this.bindings;
  }

  private width?: number;
  private readonly remote = new WeakMap<DataRow, readonly unknown[]>();

  setColumns(columns?: readonly ColumnDef[], colCount?: number): void {
    const next = new ColumnBindings(columns ?? [], this.width);
    if (next.columns !== this.bindings.columns) {
      rebindSnapshots(this.engine.dataPlane, this.sourceRows, this.remote, this.bindings, next);
    }
    this.bindings = next;
    if (colCount !== undefined) this.configuredColCount = colCount;
    else if (this.bindings.columns.length > 0)
      this.configuredColCount = this.bindings.columns.length;
  }

  setSourceRows(rows: ReadonlyArray<GridRowInput> | null, sample?: GridRowInput): void {
    const first = rows?.[0] ?? sample;
    this.width = Array.isArray(first) ? first.length : undefined;
    this.bindings = new ColumnBindings(this.bindings.columns, this.width);
    this.sourceRows = rows;
  }

  storeRemoteRow(index: number, raw: GridRowInput): void {
    const data = Array.isArray(raw) ? this.bindings.toRecord(raw) : (raw as DataRow);
    const record = this.engine.dataPlane.setRow(index, data);
    if (Array.isArray(raw)) this.remote.set(record.data, raw);
  }

  getSourceRows(): ReadonlyArray<GridRowInput> | null {
    return this.sourceRows;
  }

  get rowCount(): number {
    return Math.max(this.sourceRows?.length ?? 0, this.engine.dataPlane.rowCount);
  }

  get colCount(): number {
    if (this.configuredColCount > 0) return this.configuredColCount;
    if (this.bindings.columns.length > 0) return this.bindings.columns.length;
    const sample = this.sourceRows?.find((r) => Array.isArray(r));
    return Array.isArray(sample) ? sample.length : 0;
  }

  resolveField(col: number | string): string {
    if (typeof col === 'string') return col;
    return this.bindings.columns[col]?.field ?? String(col);
  }

  resolveColumnIndex(field: string): number {
    return this.bindings.index(field);
  }

  getRawRow(row: number): GridRowInput | undefined {
    if (!Number.isInteger(row) || row < 0) return undefined;
    if (this.sourceRows !== null) {
      return row < this.sourceRows.length ? this.sourceRows[row] : undefined;
    }
    return this.engine.dataPlane.getRowAt(row);
  }

  resolveRowId(row: number): RowId | null {
    if (row < 0) return null;
    if (this.sourceRows === null) {
      const sparseRecord = this.engine.dataPlane.getRange(row, row + 1)[0];
      return sparseRecord ? sparseRecord.id : null;
    }
    const raw = row < this.sourceRows.length ? this.sourceRows[row] : undefined;
    if (raw === undefined) return null;
    if (this.getRowIdFn) return this.getRowIdFn(raw, row);
    if (isObjectRow(raw) && isRowIdValue(raw.id)) return raw.id;
    return row;
  }

  resolveRowVersion(row: number): RowVersion | undefined {
    if (this.sourceRows === null) {
      return this.engine.dataPlane.getRange(row, row + 1)[0]?.version;
    }
    const raw = row >= 0 && row < this.sourceRows.length ? this.sourceRows[row] : undefined;
    if (raw === undefined) return undefined;
    return this.getRowVersionFn?.(raw);
  }

  toDataRow(row: number): DataRow | undefined {
    const raw = this.getRawRow(row);
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) return raw as DataRow;
    return this.bindings.toRecord(raw);
  }

  getDisplayValue(row: number, col: number): unknown {
    const def = this.bindings.columns[col];
    if (!def?.valueGetter) return this.getValue(row, col);
    const data = this.getRawRow(row);
    if (data === undefined) return undefined;
    return def.valueGetter({
      row,
      field: def.field,
      data,
      getValue: (field) => this.getValue(row, field),
    });
  }

  private readonly evaluating = new Set<number>();

  getValue(row: number, col: number | string): unknown {
    const raw = this.getRawRow(row);
    if (raw === undefined) return undefined;
    const index = typeof col === 'number' ? col : this.bindings.index(col);
    const slot = this.bindings.slot(index);
    if (slot === null) {
      if (this.evaluating.has(index)) throw new Error('Circular computed column: ' + col);
      this.evaluating.add(index);
      try {
        return this.getDisplayValue(row, index);
      } finally {
        this.evaluating.delete(index);
      }
    }
    const baseValue = Array.isArray(raw)
      ? slot >= 0 && slot < raw.length
        ? raw[slot]
        : undefined
      : (raw as DataRow)[this.resolveField(col)];
    if (!this.hasPatchesFn()) return baseValue;
    const rowId = this.resolveRowId(row);
    if (rowId === null) return baseValue;
    const patch = this.engine.changes.get(rowId, this.resolveField(col));
    return !patch || patch.status === 'rejected' ? baseValue : patch.proposedValue;
  }

  getRow(row: number): Iterable<[number | string, unknown]> {
    const count = this.colCount;
    if (row < 0 || count === 0) return [];
    const out: Array<[number, unknown]> = [];
    for (let c = 0; c < count; c++) {
      out.push([c, this.getValue(row, c)]);
    }
    return out;
  }

  getColumn(col: number | string): Iterable<[number, unknown]> {
    const rows = this.sourceRows?.length ?? this.engine.dataPlane.rowCount;
    const out: Array<[number, unknown]> = [];
    for (let r = 0; r < rows; r++) {
      const value = this.getValue(r, col);
      if (value !== undefined) out.push([r, value]);
    }
    return out;
  }

  getColumnIds(): ReadonlyArray<number | string> {
    const count = this.colCount;
    return Array.from({ length: count }, (_, i) => i);
  }
}

export function createEngineDataAccessor(options: EngineDataAccessorOptions): EngineDataAccessor {
  return new EngineDataAccessor(options);
}
