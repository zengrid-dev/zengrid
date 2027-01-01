import type { DataRow, RowId, RowVersion, ZenGridEngine } from '@zengrid/engine';
import type { ColumnDef } from '../../types/column';

export type GridRowInput = ReadonlyArray<unknown> | DataRow;

export interface EngineDataAccessorOptions {
  engine: ZenGridEngine;
  columns?: readonly ColumnDef[];
  colCount?: number;
  getRowId?: (row: GridRowInput, rowIndex: number) => RowId;
  getRowVersion?: (row: GridRowInput) => RowVersion | undefined;
  hasPatches?: () => boolean;
}

export function isRowIdValue(value: unknown): value is RowId {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return true;
  }
  return Array.isArray(value) && value.length > 0;
}

export function isObjectRow(row: unknown): row is DataRow {
  return typeof row === 'object' && row !== null && !Array.isArray(row);
}
