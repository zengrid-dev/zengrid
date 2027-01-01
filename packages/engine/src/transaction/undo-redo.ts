import type { PatchOverlay } from '../patch/patch-overlay';
import type { TransactionRecord, UndoBatchResult } from './tx-types';

/**
 * Semantic UndoRedo keyed by `(rowKey, field, batchId)` — never by view index.
 *
 * Survives sort, filter, pagination, eviction, and data reload. Supports
 * conflict-aware selective rollback (`undoBatch('ai-14')`) that leaves cells
 * modified by later human edits untouched unless `force: true`.
 */
export class SemanticUndoRedo {
  private readonly records = new Map<string, TransactionRecord>();
  private readonly undoStack: string[] = [];
  private readonly redoStack: string[] = [];
  private readonly revertedByBranch = new Map<string, Set<string>>();

  record(tx: TransactionRecord): void {
    if (this.records.has(tx.batchId)) {
      throw new Error(`Duplicate batchId "${tx.batchId}"`);
    }
    this.records.set(tx.batchId, tx);
    this.undoStack.push(tx.batchId);
    this.redoStack.length = 0;
  }

  hasRecord(batchId: string): boolean {
    return this.records.has(batchId);
  }

  snapshotStacks(): { undoStack: string[]; redoStack: string[] } {
    return { undoStack: [...this.undoStack], redoStack: [...this.redoStack] };
  }

  restoreStacks(snap: { undoStack: readonly string[]; redoStack: readonly string[] }): void {
    this.undoStack.length = 0;
    this.undoStack.push(...snap.undoStack);
    this.redoStack.length = 0;
    this.redoStack.push(...snap.redoStack);
  }

  syncPatchState(patch: {
    readonly batchId: string;
    readonly rowKey: string;
    readonly field: string;
    readonly status: TransactionRecord['entries'][number]['nextPatch']['status'];
    readonly baseVersion?: TransactionRecord['entries'][number]['nextPatch']['baseVersion'];
    readonly meta?: TransactionRecord['entries'][number]['nextPatch']['meta'];
  }, activeBranchId?: string): void {
    const tx = this.records.get(patch.batchId);
    if (!tx) return;
    if (activeBranchId !== undefined && activeBranchId !== tx.branchId) return;
    let allCommitted = true;
    for (const entry of tx.entries) {
      if (entry.rowKey === patch.rowKey && entry.field === patch.field) {
        entry.nextPatch.status = patch.status;
        if (patch.baseVersion !== undefined) entry.nextPatch.baseVersion = patch.baseVersion;
        if (patch.meta?.reviewerId) {
          (entry.nextPatch as { meta?: typeof patch.meta }).meta = {
            ...entry.nextPatch.meta,
            reviewerId: patch.meta.reviewerId,
          };
        }
      }
      if (entry.nextPatch.status !== 'committed') allCommitted = false;
    }
    if (allCommitted && tx.entries.length > 0) tx.committed = true;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  history(): readonly TransactionRecord[] {
    return Array.from(this.records.values());
  }

  getRecord(batchId: string): TransactionRecord | undefined {
    return this.records.get(batchId);
  }

  undo(overlay: PatchOverlay, activeBranchId?: string): UndoBatchResult | null {
    const batchId = this.undoStack.pop();
    if (!batchId) return null;
    const result = this.revertRecord(batchId, overlay, { force: true }, activeBranchId);
    this.redoStack.push(batchId);
    return result;
  }

  redo(overlay: PatchOverlay, activeBranchId?: string): UndoBatchResult | null {
    const batchId = this.redoStack.pop();
    if (!batchId) return null;
    const tx = this.records.get(batchId);
    if (!tx) return null;
    let applied = 0;
    for (const entry of tx.entries) {
      overlay.set(entry.nextPatch);
      applied++;
    }
    const targetBranch = activeBranchId ?? tx.branchId;
    const set = this.revertedByBranch.get(targetBranch);
    if (set) {
      set.delete(batchId);
      if (set.size === 0) this.revertedByBranch.delete(targetBranch);
    }
    if (activeBranchId === undefined || activeBranchId === tx.branchId) tx.reverted = false;
    this.undoStack.push(batchId);
    return { batchId, applied, conflicts: [] };
  }

  /**
   * Revert a specific historical batch (e.g. "Undo AI Batch #14").
   * By default, any cell touched by a different later batch is reported in
   * `conflicts[]` instead of silently clobbering newer edits.
   */
  undoBatch(
    batchId: string,
    overlay: PatchOverlay,
    options: { force?: boolean } = {},
    activeBranchId?: string
  ): UndoBatchResult {
    const result = this.revertRecord(batchId, overlay, options, activeBranchId);
    const idx = this.undoStack.lastIndexOf(batchId);
    if (idx !== -1 && result.conflicts.length === 0) {
      this.undoStack.splice(idx, 1);
      this.redoStack.push(batchId);
    }
    return result;
  }

  private revertRecord(
    batchId: string,
    overlay: PatchOverlay,
    options: { force?: boolean },
    activeBranchId?: string
  ): UndoBatchResult {
    const tx = this.records.get(batchId);
    if (!tx) return { batchId, applied: 0, conflicts: [] };
    const force = options.force ?? false;
    let applied = 0;
    const conflicts: Array<{
      rowId: typeof tx.entries[number]['rowId'];
      rowKey: string;
      field: string;
      currentBatchId: string;
    }> = [];

    for (let i = tx.entries.length - 1; i >= 0; i--) {
      const entry = tx.entries[i];
      const current = overlay.getByKeys(entry.rowKey, entry.field);
      if (!force && current && current.batchId !== batchId) {
        conflicts.push({
          rowId: entry.rowId,
          rowKey: entry.rowKey,
          field: entry.field,
          currentBatchId: current.batchId,
        });
        continue;
      }
      if (entry.previousPatch) {
        overlay.set(entry.previousPatch);
      } else {
        overlay.deleteByKeys(entry.rowKey, entry.field);
      }
      applied++;
    }

    if (conflicts.length === 0) {
      const targetBranch = activeBranchId ?? tx.branchId;
      let set = this.revertedByBranch.get(targetBranch);
      if (!set) { set = new Set<string>(); this.revertedByBranch.set(targetBranch, set); }
      set.add(batchId);
      if (activeBranchId === undefined || activeBranchId === tx.branchId) tx.reverted = true;
    }
    return { batchId, applied, conflicts };
  }

  clear(): void {
    this.records.clear();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.revertedByBranch.clear();
  }
}
