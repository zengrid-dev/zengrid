import type { SparseDataPlane } from '../data/sparse-data-plane';
import type { PatchOverlay } from '../patch/patch-overlay';
import type { Patch } from '../patch/patch-types';
import { cloneValue, encodePatchCellKey, type DataRow, type RowId, type RowVersion } from '../types';

export interface SubmittedCell {
  readonly field: string;
  readonly proposedValue: unknown;
  readonly baseVersion?: RowVersion;
  readonly patchRev: number;
  readonly commitSeq: number;
}

export interface InFlightRow {
  readonly rowId: RowId;
  readonly rowKey: string;
  readonly baseVersion?: RowVersion;
  readonly commitSeq: number;
  readonly branchId?: string;
  readonly cells: readonly SubmittedCell[];
}

export interface CommitSeqState {
  readonly byRow: Map<string, number>;
  readonly byCell: Map<string, number>;
  readonly retryableCells: Map<string, SubmittedCell>;
  readonly retryableByRow: Map<string, InFlightRow>;
}

/** Apply a succeeded row response using exact submitted cell snapshots. */
export function applySucceededRow<TRow extends DataRow>(
  overlay: PatchOverlay,
  dataPlane: SparseDataPlane<TRow>,
  seq: CommitSeqState,
  entry: InFlightRow,
  ok: { readonly rowId: RowId; readonly newVersion: RowVersion },
  touched: Patch[]
): boolean {
  const rowKey = entry.rowKey;
  const staleRow = entry.commitSeq > 0 && entry.commitSeq < (seq.byRow.get(rowKey) ?? 0);
  const submittedFields = new Set(entry.cells.map((c) => c.field));

  for (const cell of entry.cells) {
    const ck = encodePatchCellKey(rowKey, cell.field);
    const staleCell = cell.commitSeq > 0 && cell.commitSeq < (seq.byCell.get(ck) ?? 0);
    if (!staleCell) {
      dataPlane.applyCellValue(rowKey, cell.field, cell.proposedValue, staleRow ? undefined : ok.newVersion);
      if (cell.commitSeq > 0) seq.byCell.set(ck, cell.commitSeq);
    }
    const p = overlay.getByKeys(rowKey, cell.field);
    if (!p) continue;
    if (overlay.getCellRevision(rowKey, cell.field) === cell.patchRev) {
      if (!staleCell) {
        p.status = 'committed';
        if (!staleRow) p.baseVersion = ok.newVersion;
        delete p.errors;
        delete p.conflict;
        seq.retryableCells.delete(ck);
        touched.push(p);
      }
    } else if (!staleCell && !staleRow && p.status !== 'committed' && p.baseVersion === cell.baseVersion) {
      p.baseVersion = ok.newVersion;
      (p as { baseValue: unknown }).baseValue = cloneValue(cell.proposedValue);
      touched.push(p);
    }
  }

  if (!staleRow) {
    for (const p of overlay.getRowPatchesByKey(rowKey)) {
      if (submittedFields.has(p.field) || p.status === 'committed' || p.status === 'rejected') continue;
      if (entry.baseVersion !== undefined && p.baseVersion === entry.baseVersion) {
        p.baseVersion = ok.newVersion;
        touched.push(p);
      }
    }
    dataPlane.setVersion(ok.rowId, ok.newVersion);
    if (entry.commitSeq > 0) seq.byRow.set(rowKey, entry.commitSeq);
    seq.retryableByRow.delete(rowKey);
  }
  return !staleRow;
}

/** Apply a failed row response; marks only matching non-stale submitted cells as retryable or terminal error. */
export function applyFailedRow(
  overlay: PatchOverlay,
  seq: CommitSeqState,
  entry: InFlightRow,
  fail: { readonly rowId: RowId; readonly message: string; readonly code?: string; readonly retryable?: boolean },
  touched: Patch[]
): { applied: boolean; retryable: boolean } {
  const retryable = fail.retryable !== false;
  let applied = false;
  for (const cell of entry.cells) {
    const ck = encodePatchCellKey(entry.rowKey, cell.field);
    const staleCell = cell.commitSeq > 0 && cell.commitSeq < (seq.byCell.get(ck) ?? 0);
    if (staleCell) continue;
    const p = overlay.getByKeys(entry.rowKey, cell.field);
    if (!p || overlay.getCellRevision(entry.rowKey, cell.field) !== cell.patchRev || p.status === 'committed' || p.status === 'rejected') {
      continue;
    }
    p.status = 'error';
    p.retryCount = (p.retryCount ?? 0) + 1;
    p.errors = [{ code: fail.code ?? 'COMMIT_FAILED', field: p.field, message: fail.message, severity: 'error' }];
    if (retryable) seq.retryableCells.set(ck, cell);
    else seq.retryableCells.delete(ck);
    touched.push(p);
    applied = true;
  }
  if (applied) {
    if (retryable) seq.retryableByRow.set(entry.rowKey, entry);
    else seq.retryableByRow.delete(entry.rowKey);
  }
  return { applied, retryable: applied && retryable };
}

/** Apply a conflict row response to matching non-stale submitted cells without clobbering newer edits. */
export function applyConflictRow<TRow extends DataRow>(
  overlay: PatchOverlay,
  dataPlane: SparseDataPlane<TRow>,
  seq: CommitSeqState,
  entry: InFlightRow,
  c: { readonly rowId: RowId; readonly expectedVersion?: RowVersion; readonly actualVersion?: RowVersion; readonly serverValues?: Record<string, unknown> },
  touched: Patch[]
): boolean {
  const staleRow = entry.commitSeq > 0 && entry.commitSeq < (seq.byRow.get(entry.rowKey) ?? 0);
  let applied = false;
  for (const cell of entry.cells) {
    const ck = encodePatchCellKey(entry.rowKey, cell.field);
    const staleCell = cell.commitSeq > 0 && cell.commitSeq < (seq.byCell.get(ck) ?? 0);
    if (staleCell) continue;
    const p = overlay.getByKeys(entry.rowKey, cell.field);
    if (!p || overlay.getCellRevision(entry.rowKey, cell.field) !== cell.patchRev || p.status === 'committed' || p.status === 'rejected') {
      continue;
    }
    p.status = 'conflict';
    p.conflict = {
      expectedVersion: c.expectedVersion ?? p.baseVersion,
      actualVersion: c.actualVersion,
      ...(c.serverValues && p.field in c.serverValues ? { serverValue: c.serverValues[p.field] } : {}),
    };
    seq.retryableCells.delete(ck);
    touched.push(p);
    applied = true;
  }
  if (c.actualVersion !== undefined && !staleRow) {
    dataPlane.setVersion(c.rowId, c.actualVersion);
    applied = true;
  }
  if (!staleRow && applied) seq.retryableByRow.delete(entry.rowKey);
  return applied;
}
