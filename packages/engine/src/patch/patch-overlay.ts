import {
  cloneValue, encodePatchCellKey, encodeRowKey, isForbiddenKey,
  type PatchStatus, type RowId, type RowVersion,
} from '../types';
import { computePatchStats, filterPatches } from './patch-queries';
import type { Patch, PatchFilter, PatchStats, SerializedPatchOverlay } from './patch-types';

/**
 * PatchOverlay — sparse `(rowId, field) -> Patch` staging layer.
 * Floats above loaded/unloaded pages without mutating base rows until commit.
 */
export class PatchOverlay {
  private readonly patches = new Map<string, Patch>();
  private readonly byRowKey = new Map<string, Set<string>>();
  private readonly byBatchId = new Map<string, Set<string>>();
  private readonly cellRevs = new Map<string, number>();
  private revSeq = 0;

  private addIdx(map: Map<string, Set<string>>, group: string, cellKey: string): void {
    let set = map.get(group);
    if (!set) { set = new Set<string>(); map.set(group, set); }
    set.add(cellKey);
  }

  private remIdx(map: Map<string, Set<string>>, group: string, cellKey: string): void {
    const set = map.get(group);
    if (!set) return;
    set.delete(cellKey);
    if (set.size === 0) map.delete(group);
  }

  private collect(set: Set<string> | undefined): Patch[] {
    if (!set) return [];
    const out: Patch[] = [];
    for (const key of set) {
      const p = this.patches.get(key);
      if (p) out.push(p);
    }
    return out;
  }

  private tagReviewer(patch: Patch, reviewerId?: string): void {
    if (reviewerId) (patch as { meta?: { reviewerId?: string } }).meta = { ...patch.meta, reviewerId };
  }

  set(patch: Patch): void {
    if (isForbiddenKey(patch.field)) throw new TypeError(`PatchOverlay: forbidden field "${patch.field}"`);
    const cellKey = encodePatchCellKey(patch.rowKey, patch.field);
    const prev = this.patches.get(cellKey);
    if (prev) {
      this.remIdx(this.byRowKey, prev.rowKey, cellKey);
      this.remIdx(this.byBatchId, prev.batchId, cellKey);
    }
    const stored: Patch = {
      ...patch,
      baseValue: cloneValue(patch.baseValue),
      proposedValue: cloneValue(patch.proposedValue),
      ...(patch.errors ? { errors: patch.errors.map((e) => ({ ...e })) } : {}),
      ...(patch.conflict ? { conflict: { ...patch.conflict } } : {}),
      ...(patch.meta ? { meta: { ...patch.meta } } : {}),
    };
    this.patches.set(cellKey, stored);
    this.cellRevs.set(cellKey, ++this.revSeq);
    this.addIdx(this.byRowKey, stored.rowKey, cellKey);
    this.addIdx(this.byBatchId, stored.batchId, cellKey);
  }

  getCellRevision(rowKey: string, field: string): number {
    return this.cellRevs.get(encodePatchCellKey(rowKey, field)) ?? 0;
  }

  hasDirtyRow(rowKey: string): boolean {
    const set = this.byRowKey.get(rowKey);
    if (!set) return false;
    for (const key of set) {
      const p = this.patches.get(key);
      if (p && p.status !== 'committed') return true;
    }
    return false;
  }

  get(rowId: RowId, field: string): Patch | undefined { return this.getByKeys(encodeRowKey(rowId), field); }
  getByKeys(rowKey: string, field: string): Patch | undefined { return this.patches.get(encodePatchCellKey(rowKey, field)); }
  has(rowId: RowId, field: string): boolean { return this.patches.has(encodePatchCellKey(encodeRowKey(rowId), field)); }
  delete(rowId: RowId, field: string): boolean { return this.deleteByKeys(encodeRowKey(rowId), field); }

  deleteByKeys(rowKey: string, field: string): boolean {
    const cellKey = encodePatchCellKey(rowKey, field);
    const prev = this.patches.get(cellKey);
    if (!prev) return false;
    this.patches.delete(cellKey);
    this.cellRevs.delete(cellKey);
    this.remIdx(this.byRowKey, prev.rowKey, cellKey);
    this.remIdx(this.byBatchId, prev.batchId, cellKey);
    return true;
  }

  getEffectiveValue(rowId: RowId, field: string, baseValue: unknown): unknown {
    const patch = this.get(rowId, field);
    return !patch || patch.status === 'rejected' ? baseValue : patch.proposedValue;
  }

  getRowPatches(rowId: RowId): Patch[] { return this.getRowPatchesByKey(encodeRowKey(rowId)); }
  getRowPatchesByKey(rowKey: string): Patch[] { return this.collect(this.byRowKey.get(rowKey)); }
  getBatchPatches(batchId: string): Patch[] { return this.collect(this.byBatchId.get(batchId)); }
  list(filter?: PatchFilter): Patch[] { return filterPatches(this.patches.values(), filter); }

  setStatus(rowId: RowId, field: string, status: PatchStatus, reviewerId?: string): boolean {
    const patch = this.get(rowId, field);
    if (!patch) return false;
    patch.status = status;
    this.tagReviewer(patch, reviewerId);
    return true;
  }

  acceptBatch(batchId: string, reviewerId?: string): number {
    let count = 0;
    for (const p of this.getBatchPatches(batchId)) {
      if (p.status === 'pending' || p.status === 'rejected') {
        p.status = 'accepted'; this.tagReviewer(p, reviewerId); count++;
      }
    }
    return count;
  }

  rejectBatch(batchId: string, reviewerId?: string): number {
    let count = 0;
    for (const p of this.getBatchPatches(batchId)) {
      if (p.status === 'pending' || p.status === 'accepted') {
        p.status = 'rejected'; this.tagReviewer(p, reviewerId); count++;
      }
    }
    return count;
  }

  acceptByConfidence(minConfidence: number, reviewerId?: string): number {
    let count = 0;
    for (const p of this.patches.values()) {
      if (p.status === 'pending' && p.confidence !== undefined && p.confidence >= minConfidence) {
        p.status = 'accepted'; this.tagReviewer(p, reviewerId); count++;
      }
    }
    return count;
  }

  rebaseRow(rowId: RowId, nextBaseVersion: RowVersion, nextRowValues?: Record<string, unknown>): number {
    let updated = 0;
    for (const p of this.getRowPatchesByKey(encodeRowKey(rowId))) {
      if (p.status === 'committed') continue;
      p.baseVersion = nextBaseVersion;
      if (nextRowValues && p.field in nextRowValues) {
        (p as { baseValue: unknown }).baseValue = cloneValue(nextRowValues[p.field]);
      }
      if (p.status === 'conflict') { p.status = 'pending'; delete p.conflict; }
      updated++;
    }
    return updated;
  }

  clearCommitted(): number {
    let removed = 0;
    for (const [cellKey, p] of Array.from(this.patches.entries())) {
      if (p.status !== 'committed') continue;
      this.patches.delete(cellKey);
      this.cellRevs.delete(cellKey);
      this.remIdx(this.byRowKey, p.rowKey, cellKey);
      this.remIdx(this.byBatchId, p.batchId, cellKey);
      removed++;
    }
    return removed;
  }

  clear(): void {
    this.patches.clear();
    this.byRowKey.clear();
    this.byBatchId.clear();
    this.cellRevs.clear();
    this.revSeq++;
  }
  getStats(): PatchStats { return computePatchStats(this.patches); }

  serialize(): SerializedPatchOverlay {
    return {
      version: 1,
      patches: Array.from(this.patches.values()).map((p) => ({
        ...p, baseValue: cloneValue(p.baseValue), proposedValue: cloneValue(p.proposedValue),
      })),
    };
  }

  restore(snapshot: SerializedPatchOverlay): void {
    this.clear();
    for (const p of snapshot.patches) this.set(p);
  }
}
