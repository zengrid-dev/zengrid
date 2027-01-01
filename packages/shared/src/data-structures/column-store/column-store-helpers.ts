import type { BitSet } from '../../collections/bitset';
import type { ColumnType } from './column-store.interface';

export function createColumnBuffer(type: ColumnType, size: number): Int32Array | Float64Array | any[] {
  switch (type) {
    case 'int32':
      return new Int32Array(size);
    case 'float64':
      return new Float64Array(size);
    case 'string':
    case 'boolean':
      return new Array(size).fill(null);
    default:
      throw new Error(`Unknown column type: ${type}`);
  }
}

export function coerceNumeric(value: any, type: ColumnType): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (Number.isNaN(num)) return null;
  if (type === 'int32') {
    if (!Number.isFinite(num)) return null;
    return Math.floor(num) | 0;
  }
  return num;
}

export function coerceNonNumeric(value: any, type: ColumnType): any {
  if (value === null || value === undefined) return null;
  return type === 'boolean' ? Boolean(value) : String(value);
}

export function writeNumericCell(
  column: Int32Array | Float64Array,
  mask: BitSet,
  index: number,
  type: ColumnType,
  value: any
): void {
  const coerced = coerceNumeric(value, type);
  if (coerced === null) {
    column[index] = 0;
    mask.set(index);
  } else {
    column[index] = coerced;
    mask.clear(index);
  }
}

export function fillColumnBuffer(
  column: Int32Array | Float64Array | any[],
  nullMask: BitSet | undefined,
  type: ColumnType,
  value: any
): void {
  if (column instanceof Int32Array || column instanceof Float64Array) {
    const coerced = coerceNumeric(value, type);
    if (coerced === null) {
      column.fill(0);
      nullMask?.fillAll();
    } else {
      column.fill(coerced);
      nullMask?.clearAll();
    }
  } else {
    column.fill(coerceNonNumeric(value, type));
  }
}
