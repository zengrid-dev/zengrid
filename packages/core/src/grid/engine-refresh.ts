import { encodePatchCellKey, type Patch, type RowId, type ZenGridEngine } from '@zengrid/engine';
import type { GridStoreImpl } from '../reactive/store';
import type { CellRef } from '../types';
import type { GridCoordinateResolver } from './mutation-contract.types';

export interface PatchRefreshState {
  readonly rowId: RowId;
  readonly field: string;
  readonly signature: string;
}

/**
 * Keep source identities until after the query runs. A draft, rejection, or
 * removed patch can move a row or add it to a previously empty result.
 */
export function refreshChangedEngineCells(
  engine: ZenGridEngine,
  store: GridStoreImpl,
  coords: GridCoordinateResolver,
  patches: readonly Patch[],
  prevPatchKeys: Map<string, PatchRefreshState>,
  hasValueGetters = false
): Map<string, PatchRefreshState> {
  const nextKeys = new Map<string, PatchRefreshState>();
  const changed: CellRef[] = [];
  let unknownCoordinates = false;

  function markChanged({ rowId, field }: PatchRefreshState): void {
    const row = coords.resolveSourceRowById(rowId);
    const col = coords.resolveColumnIndex(field);
    if (row === undefined || col < 0) unknownCoordinates = true;
    else changed.push({ row, col });
  }

  for (const p of patches) {
    const key = encodePatchCellKey(p.rowKey, p.field);
    const signature = `${engine.changes.getCellRevision(p.rowKey, p.field)}:${p.status}`;
    const previous = prevPatchKeys.get(key);
    if (previous?.signature === signature) {
      nextKeys.set(key, previous);
    } else {
      const state = { rowId: p.rowId, field: p.field, signature };
      nextKeys.set(key, state);
      markChanged(state);
    }
  }
  for (const [key, previous] of prevPatchKeys) {
    if (!nextKeys.has(key)) markChanged(previous);
  }
  if (!unknownCoordinates && changed.length === 0) return nextKeys;

  const viewBefore = store.getUnphased('rows.viewIndices');
  if (store.hasAction('sort:invalidateColumns')) {
    const cols = unknownCoordinates ? undefined : changed.map((cell) => cell.col);
    store.exec('sort:invalidateColumns', cols);
  }
  if (store.hasAction('filter:invalidateRows')) {
    const rows = unknownCoordinates ? undefined : changed.map((cell) => cell.row);
    store.exec('filter:invalidateRows', rows);
  }

  const viewChanged = viewBefore !== store.getUnphased('rows.viewIndices');
  if (viewChanged && viewBefore && store.hasAction('core:restoreFocus')) {
    store.exec('core:restoreFocus', viewBefore);
  }
  if (viewChanged && store.hasAction('rendering:syncAfterPipeline')) {
    store.exec('rendering:syncAfterPipeline');
  } else if (unknownCoordinates || hasValueGetters || viewChanged || changed.length > 64) {
    if (store.hasAction('rendering:refresh')) store.exec('rendering:refresh');
  } else {
    // Targeted paints take viewport coordinates on both axes. A hidden
    // field has no target, even if another column now occupies its ordinal.
    const columns = store.getUnphased('column.viewByData') as ReadonlyMap<number, number> | undefined;
    const visible: CellRef[] = [];
    for (const { row, col } of changed) {
      const viewRow = coords.sourceToViewRow(row);
      const viewCol = columns ? columns.get(col) : col;
      if (viewRow >= 0 && viewCol !== undefined) visible.push({ row: viewRow, col: viewCol });
    }
    if (visible.length > 0 && store.hasAction('rendering:updateCells')) {
      store.exec('rendering:updateCells', visible);
    } else if (store.hasAction('rendering:refresh')) {
      store.exec('rendering:refresh');
    }
  }
  return nextKeys;
}
