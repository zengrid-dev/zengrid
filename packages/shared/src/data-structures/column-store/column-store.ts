import { BitSet } from '../../collections/bitset';
import type {
  ColumnStore as IColumnStore,
  ColumnStoreOptions,
  ColumnDefinition,
  ColumnType,
  AggregateOperation,
  AggregationResult,
} from './column-store.interface';
import { aggregateNumericColumn } from './column-store-aggregate';
import {
  createColumnBuffer,
  coerceNonNumeric,
  fillColumnBuffer,
  writeNumericCell,
} from './column-store-helpers';

/**
 * ColumnStore — Column-oriented storage with typed arrays + BitSet null bitmaps.
 */
export class ColumnStore implements IColumnStore {
  private data = new Map<string, Int32Array | Float64Array | any[]>();
  private nullMasks = new Map<string, BitSet>();
  private columnTypes = new Map<string, ColumnType>();
  private rows: number;
  private autoGrow: boolean;

  constructor(options: ColumnStoreOptions = {}) {
    this.rows = options.rowCount ?? 0;
    this.autoGrow = options.autoGrow ?? false;
    if (options.columns) {
      for (const col of options.columns) {
        this.addColumn(col);
      }
    }
  }

  addColumn(definition: ColumnDefinition): void {
    if (this.data.has(definition.name)) {
      throw new Error(`Column '${definition.name}' already exists`);
    }

    const column = createColumnBuffer(definition.type, this.rows);
    const isNumeric = definition.type === 'int32' || definition.type === 'float64';
    const nullMask = isNumeric ? new BitSet(this.rows) : undefined;

    if (definition.defaultValue !== undefined) {
      fillColumnBuffer(column, nullMask, definition.type, definition.defaultValue);
    }

    this.data.set(definition.name, column);
    this.columnTypes.set(definition.name, definition.type);
    if (nullMask) this.nullMasks.set(definition.name, nullMask);
  }

  removeColumn(columnName: string): boolean {
    const deleted = this.data.delete(columnName);
    if (deleted) {
      this.columnTypes.delete(columnName);
      this.nullMasks.delete(columnName);
    }
    return deleted;
  }

  hasColumn(columnName: string): boolean {
    return this.data.has(columnName);
  }

  getValue(row: number, columnName: string): any {
    this.ensureRowExists(row);
    const column = this.data.get(columnName);
    if (!column) return undefined;
    const mask = this.nullMasks.get(columnName);
    if (mask && mask.get(row)) return null;
    return column[row];
  }

  setValue(row: number, columnName: string, value: any): void {
    this.ensureRowExists(row);
    const column = this.data.get(columnName);
    if (!column) throw new Error(`Column '${columnName}' does not exist`);

    const type = this.columnTypes.get(columnName)!;
    if (column instanceof Int32Array || column instanceof Float64Array) {
      writeNumericCell(column, this.nullMasks.get(columnName)!, row, type, value);
    } else {
      column[row] = coerceNonNumeric(value, type);
    }
  }

  getRow(row: number): Record<string, any> {
    this.ensureRowExists(row);
    const result: Record<string, any> = {};
    for (const [name, column] of this.data.entries()) {
      const mask = this.nullMasks.get(name);
      result[name] = mask && mask.get(row) ? null : column[row];
    }
    return result;
  }

  setRow(row: number, values: Record<string, any>): void {
    this.ensureRowExists(row);
    for (const [columnName, value] of Object.entries(values)) {
      if (this.hasColumn(columnName)) this.setValue(row, columnName, value);
    }
  }

  getColumn(columnName: string): any[] {
    const column = this.data.get(columnName);
    if (!column) throw new Error(`Column '${columnName}' does not exist`);
    const mask = this.nullMasks.get(columnName);
    if (!mask || !mask.hasAny()) return Array.from(column);

    const out = new Array(this.rows);
    for (let i = 0; i < this.rows; i++) {
      out[i] = mask.get(i) ? null : column[i];
    }
    return out;
  }

  setColumn(columnName: string, values: any[]): void {
    if (values.length !== this.rows) {
      throw new Error(`Values length (${values.length}) must match row count (${this.rows})`);
    }
    const column = this.data.get(columnName);
    if (!column) throw new Error(`Column '${columnName}' does not exist`);

    const type = this.columnTypes.get(columnName)!;
    if (column instanceof Int32Array || column instanceof Float64Array) {
      const mask = this.nullMasks.get(columnName)!;
      for (let i = 0; i < values.length; i++) {
        writeNumericCell(column, mask, i, type, values[i]);
      }
    } else {
      for (let i = 0; i < values.length; i++) {
        column[i] = coerceNonNumeric(values[i], type);
      }
    }
  }

  aggregate(columnName: string, operation: AggregateOperation): AggregationResult {
    const column = this.data.get(columnName);
    if (!column) throw new Error(`Column '${columnName}' does not exist`);
    const type = this.columnTypes.get(columnName)!;
    if (type !== 'int32' && type !== 'float64') {
      throw new Error(`Cannot aggregate non-numeric column '${columnName}' (type: ${type})`);
    }
    return aggregateNumericColumn(
      column as Int32Array | Float64Array,
      this.nullMasks.get(columnName),
      this.rows,
      columnName,
      operation
    );
  }

  addRows(count: number): void {
    if (count <= 0) return;
    const newRowCount = this.rows + count;

    for (const [name, oldColumn] of this.data.entries()) {
      const type = this.columnTypes.get(name)!;
      const newColumn = createColumnBuffer(type, newRowCount);
      if (
        (newColumn instanceof Int32Array && oldColumn instanceof Int32Array) ||
        (newColumn instanceof Float64Array && oldColumn instanceof Float64Array)
      ) {
        newColumn.set(oldColumn);
        this.nullMasks.get(name)?.resize(newRowCount);
      } else {
        for (let i = 0; i < this.rows; i++) (newColumn as any[])[i] = (oldColumn as any[])[i];
      }
      this.data.set(name, newColumn);
    }
    this.rows = newRowCount;
  }

  clear(): void {
    for (const [name, column] of this.data.entries()) {
      if (column instanceof Int32Array || column instanceof Float64Array) {
        column.fill(0);
        this.nullMasks.get(name)?.clearAll();
      } else {
        column.fill(null);
      }
    }
  }

  private ensureRowExists(row: number): void {
    if (row < 0) throw new RangeError(`Row index ${row} must be non-negative`);
    if (row >= this.rows) {
      if (this.autoGrow) this.addRows(row - this.rows + 1);
      else throw new RangeError(`Row index ${row} out of bounds [0, ${this.rows - 1}]`);
    }
  }

  get rowCount(): number { return this.rows; }
  get columnCount(): number { return this.data.size; }
  get columns(): ReadonlyArray<string> { return Array.from(this.data.keys()); }
}
