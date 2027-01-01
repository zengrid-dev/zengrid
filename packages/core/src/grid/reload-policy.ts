import type { RowId, RowVersion, ZenGridEngine } from '@zengrid/engine';
import type { GridRowInput } from '../data/data-accessor/engine-data-accessor';

function isRowIdValue(value: unknown): value is RowId {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return true;
  }
  return Array.isArray(value) && value.length > 0;
}

function isObjectRow(row: unknown): row is Record<string, unknown> {
  return typeof row === 'object' && row !== null && !Array.isArray(row);
}

export function resolveIncomingRowId(
  row: GridRowInput,
  index: number,
  userGetRowId?: (row: GridRowInput, idx: number) => RowId
): RowId {
  if (userGetRowId) return userGetRowId(row, index);
  if (isObjectRow(row) && isRowIdValue(row.id)) return row.id;
  return index;
}

/**
 * Returns true when rows carry stable logical identity (either via a custom
 * `getRowId` callback or via an explicit `.id` property on object rows).
 */
export function hasStableRowIdentity(
  rows: ReadonlyArray<GridRowInput>,
  hasCustomGetRowId: boolean
): boolean {
  if (hasCustomGetRowId) return true;
  if (rows.length === 0) return false;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!isObjectRow(row) || !isRowIdValue(row.id)) return false;
  }
  return true;
}

/** Push the current overlay/tx snapshot into `engine.store` after direct overlay cleanup. */
export function syncEngineStore(engine: ZenGridEngine): void {
  engine.store.sync({
    revision: engine.tx.currentRevision,
    activeBranchId: engine.tx.activeBranchId,
    rowCount: engine.dataPlane.rowCount,
    canUndo: engine.tx.undoRedo.canUndo,
    canRedo: engine.tx.undoRedo.canRedo,
    stats: engine.changes.getStats(),
    changes: engine.changes.list(),
    checkpoints: engine.tx.branchDag.listCheckpoints(),
    branches: engine.tx.branchDag.listBranches(),
  });
}

/**
 * Clear committed overlay patches for reloaded rows whose fresh data is either
 * unversioned or has a different version than `patch.baseVersion`.
 * Uncommitted (pending/accepted/error/conflict) patches are always preserved.
 */
export function clearStaleCommittedPatches(
  engine: ZenGridEngine,
  rows: ReadonlyArray<GridRowInput>,
  resolveRowId: (row: GridRowInput, index: number) => RowId,
  resolveRowVersion?: (row: GridRowInput) => RowVersion | undefined
): number {
  if (engine.changes.getStats().committed === 0) return 0;
  let removed = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowId = resolveRowId(row, i);
    const rowKey = engine.getRowKey(rowId);
    const patches = engine.changes.getRowPatchesByKey(rowKey);
    if (patches.length === 0) continue;
    const incomingVersion = resolveRowVersion?.(row);
    for (const p of patches) {
      if (p.status !== 'committed') continue;
      if (
        incomingVersion === undefined ||
        p.baseVersion === undefined ||
        incomingVersion !== p.baseVersion
      ) {
        if (engine.changes.deleteByKeys(p.rowKey, p.field)) removed++;
      }
    }
  }
  return removed;
}
