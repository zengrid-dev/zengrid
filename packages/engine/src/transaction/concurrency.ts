import type { SparseDataPlane } from '../data/sparse-data-plane';
import type { PatchOverlay } from '../patch/patch-overlay';
import type { Patch } from '../patch/patch-types';
import { cloneValue, encodePatchCellKey, encodeRowKey, type DataRow, type RowId, type RowVersion } from '../types';
import {
  applyConflictRow, applyFailedRow, applySucceededRow,
  type CommitSeqState, type InFlightRow, type SubmittedCell,
} from './commit-apply';
import type { AppliedCommitSummary, CommitResult, CommitRowPayload, PrepareCommitOptions } from './tx-types';

/** Check staged patches against server versions; mismatches become `conflict`. */
export function detectVersionConflicts(
  overlay: PatchOverlay,
  serverVersions: ReadonlyMap<string, RowVersion>,
  serverValuesByRowKey?: ReadonlyMap<string, Record<string, unknown>>
): RowId[] {
  const seen = new Set<string>();
  const out: RowId[] = [];
  for (const patch of overlay.list({ status: ['pending', 'accepted'] })) {
    if (patch.baseVersion === undefined) continue;
    const actual = serverVersions.get(patch.rowKey);
    if (actual === undefined || actual === patch.baseVersion) continue;
    patch.status = 'conflict';
    const serverRow = serverValuesByRowKey?.get(patch.rowKey);
    patch.conflict = {
      expectedVersion: patch.baseVersion,
      actualVersion: actual,
      ...(serverRow && patch.field in serverRow ? { serverValue: serverRow[patch.field] } : {}),
    };
    if (!seen.has(patch.rowKey)) { seen.add(patch.rowKey); out.push(patch.rowId); }
  }
  return out;
}

/**
 * Tracks in-flight correlated commits, overlapping/out-of-order replies,
 * and retryable commit failures (strictly distinct from schema errors).
 */
export class CommitTracker {
  private commitSeq = 0;
  private readonly inFlight = new Map<string, Map<string, InFlightRow>>();
  private readonly seq: CommitSeqState = {
    byRow: new Map(),
    byCell: new Map(),
    retryableCells: new Map(),
    retryableByRow: new Map(),
  };

  clear(): void {
    this.inFlight.clear();
    this.seq.byRow.clear();
    this.seq.byCell.clear();
    this.seq.retryableCells.clear();
    this.seq.retryableByRow.clear();
  }

  getTrackingStats(): { inFlight: number; byRow: number; byCell: number } {
    return {
      inFlight: this.inFlight.size,
      byRow: this.seq.byRow.size,
      byCell: this.seq.byCell.size,
    };
  }

  prepare<TRow extends DataRow>(
    overlay: PatchOverlay,
    dataPlane: SparseDataPlane<TRow>,
    opts: PrepareCommitOptions = {},
    branchId?: string
  ): CommitRowPayload[] {
    const statuses = opts.statuses ?? ['accepted'];
    const includeRetry = opts.retryFailed ?? (opts.statuses === undefined || opts.statuses.includes('accepted'));
    const allowed = opts.rowIds ? new Set(opts.rowIds.map((id) => encodeRowKey(id))) : null;
    const commitSeq = ++this.commitSeq;
    const commitId = `commit-${commitSeq}`;
    const byRow = new Map<string, { payload: CommitRowPayload; cells: SubmittedCell[] }>();

    const candidates: Patch[] = [...overlay.list({ status: statuses })];
    if (includeRetry && this.seq.retryableCells.size > 0) {
      for (const p of overlay.list({ status: 'error' })) {
        const retry = this.seq.retryableCells.get(encodePatchCellKey(p.rowKey, p.field));
        if (retry && retry.patchRev === overlay.getCellRevision(p.rowKey, p.field)) candidates.push(p);
      }
    }

    for (const p of candidates) {
      if (allowed && !allowed.has(p.rowKey)) continue;
      let group = byRow.get(p.rowKey);
      if (!group) {
        group = {
          payload: {
            commitId, rowId: p.rowId, rowKey: p.rowKey,
            baseVersion: p.baseVersion ?? dataPlane.getVersionByKey(p.rowKey),
            changes: {}, patchCount: 0,
          },
          cells: [],
        };
        byRow.set(p.rowKey, group);
      }
      group.payload.changes[p.field] = p.proposedValue;
      (group.payload as { patchCount: number }).patchCount++;
      group.cells.push({
        field: p.field, proposedValue: cloneValue(p.proposedValue),
        baseVersion: p.baseVersion ?? group.payload.baseVersion,
        patchRev: overlay.getCellRevision(p.rowKey, p.field), commitSeq,
      });
    }

    if (byRow.size > 0) {
      const rowMap = new Map<string, InFlightRow>();
      for (const [rk, g] of byRow) {
        rowMap.set(rk, {
          rowId: g.payload.rowId, rowKey: rk, baseVersion: g.payload.baseVersion,
          commitSeq, ...(branchId !== undefined ? { branchId } : {}), cells: g.cells,
        });
      }
      this.inFlight.set(commitId, rowMap);
    }
    return Array.from(byRow.values(), (g) => g.payload);
  }

  private validateApplyPreconditions(result: CommitResult): void {
    if (result.commitId !== undefined) return;
    const rowKeys = new Set<string>();
    for (const ok of result.succeeded) rowKeys.add(encodeRowKey(ok.rowId));
    for (const fail of result.failed) rowKeys.add(encodeRowKey(fail.rowId));
    for (const c of result.conflicts) rowKeys.add(encodeRowKey(c.rowId));
    for (const rowKey of rowKeys) {
      let matchCount = 0;
      for (const map of this.inFlight.values()) {
        if (map.has(rowKey)) matchCount++;
      }
      if (matchCount > 1) {
        throw new Error(
          `Ambiguous commit result without commitId for row "${rowKey}" (${matchCount} in-flight commits)`
        );
      }
    }
  }

  private takeInFlightRow(
    commitId: string | undefined,
    rowKey: string,
    overlay: PatchOverlay,
    rowId: RowId,
    activeBranchId?: string
  ): InFlightRow | null {
    const matchesBranch = (row: InFlightRow): boolean =>
      activeBranchId === undefined || row.branchId === undefined || row.branchId === activeBranchId;

    if (commitId !== undefined) {
      const map = this.inFlight.get(commitId);
      const row = map?.get(rowKey) ?? null;
      if (!row || !matchesBranch(row)) return null;
      map!.delete(rowKey);
      if (map!.size === 0) this.inFlight.delete(commitId);
      return row;
    }
    for (const [cid, map] of this.inFlight) {
      const row = map.get(rowKey);
      if (!row) continue;
      if (!matchesBranch(row)) return null;
      map.delete(rowKey);
      if (map.size === 0) this.inFlight.delete(cid);
      return row;
    }
    const retryRow = this.seq.retryableByRow.get(rowKey);
    if (retryRow) {
      if (!matchesBranch(retryRow)) return null;
      this.seq.retryableByRow.delete(rowKey);
      return retryRow;
    }
    const accepted = overlay.getRowPatchesByKey(rowKey).filter((p) => p.status === 'accepted');
    if (accepted.length === 0) return null;
    return {
      rowId, rowKey, baseVersion: accepted[0].baseVersion, commitSeq: 0,
      ...(activeBranchId !== undefined ? { branchId: activeBranchId } : {}),
      cells: accepted.map((p) => ({
        field: p.field, proposedValue: cloneValue(p.proposedValue),
        baseVersion: p.baseVersion, patchRev: overlay.getCellRevision(rowKey, p.field), commitSeq: 0,
      })),
    };
  }

  apply<TRow extends DataRow>(
    overlay: PatchOverlay,
    dataPlane: SparseDataPlane<TRow>,
    result: CommitResult,
    activeBranchId?: string
  ): { summary: AppliedCommitSummary; touched: Patch[] } {
    this.validateApplyPreconditions(result);
    let committedRows = 0, failedRows = 0, conflictRows = 0;
    const retryableRowIds: RowId[] = [];
    const touched: Patch[] = [];

    for (const ok of result.succeeded) {
      const entry = this.takeInFlightRow(result.commitId, encodeRowKey(ok.rowId), overlay, ok.rowId, activeBranchId);
      if (entry && applySucceededRow(overlay, dataPlane, this.seq, entry, ok, touched)) committedRows++;
    }
    for (const fail of result.failed) {
      const entry = this.takeInFlightRow(result.commitId, encodeRowKey(fail.rowId), overlay, fail.rowId, activeBranchId);
      if (!entry) continue;
      const outcome = applyFailedRow(overlay, this.seq, entry, fail, touched);
      if (outcome.applied) {
        if (outcome.retryable) retryableRowIds.push(fail.rowId);
        failedRows++;
      }
    }
    for (const c of result.conflicts) {
      const entry = this.takeInFlightRow(result.commitId, encodeRowKey(c.rowId), overlay, c.rowId, activeBranchId);
      if (!entry) continue;
      if (applyConflictRow(overlay, dataPlane, this.seq, entry, c, touched)) conflictRows++;
    }
    if (this.inFlight.size === 0) {
      this.seq.byRow.clear();
      this.seq.byCell.clear();
    }
    return { summary: { committedRows, failedRows, conflictRows, retryableRowIds }, touched };
  }
}

/** Standalone helper preserving backwards-compatible export. */
export function prepareCommitPayloads<TRow extends DataRow>(
  overlay: PatchOverlay, dataPlane: SparseDataPlane<TRow>, opts: PrepareCommitOptions = {}
): CommitRowPayload[] {
  return new CommitTracker().prepare(overlay, dataPlane, opts);
}

/** Standalone helper preserving backwards-compatible export. */
export function applyCommitResult<TRow extends DataRow>(
  overlay: PatchOverlay, dataPlane: SparseDataPlane<TRow>, result: CommitResult
): AppliedCommitSummary {
  return new CommitTracker().apply(overlay, dataPlane, result).summary;
}
