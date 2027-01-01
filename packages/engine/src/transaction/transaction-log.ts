import { EventEmitter } from '@zengrid/shared';
import type { SparseDataPlane } from '../data/sparse-data-plane';
import type { PatchOverlay } from '../patch/patch-overlay';
import type { Patch, PatchProposal } from '../patch/patch-types';
import type { ValidationRuleIR } from '../rules/rule-types';
import type { SchemaRegistry } from '../schema/schema-registry';
import type { DataRow, RowId, RowVersion } from '../types';
import { exportAuditLog, type AuditExportOptions } from './audit-export';
import { BranchDagManager } from './branch-dag';
import { CommitTracker, detectVersionConflicts } from './concurrency';
import { stageProposalBatch } from './propose-stage';
import type {
  AppliedCommitSummary, BranchNode, Checkpoint, CommitResult, CommitRowPayload, EngineEvents,
  PrepareCommitOptions, ProposeResult, TransactionMeta, TransactionRecord, UndoBatchResult,
} from './tx-types';
import { SemanticUndoRedo } from './undo-redo';

/** Single mutation pipeline for human edits, paste, autofill, import, rules, and AI proposals. */
export class TransactionLog<TRow extends DataRow = DataRow> {
  readonly events = new EventEmitter<EngineEvents>();
  private history = new SemanticUndoRedo();
  private branches = new BranchDagManager();
  private commitTracker = new CommitTracker();
  private disposed = false;
  private transferred = false;

  get undoRedo(): SemanticUndoRedo { return this.history; }
  get branchDag(): BranchDagManager { return this.branches; }

  /** Move a disposed view's session into a fresh engine with the same schema and overlay.
   * Event listeners, the data plane and all grid closures stay with their original owner.
   */
  resumeHistory(previous: TransactionLog<TRow>): void {
    if (!previous.disposed || previous.transferred || this.disposed || this.revision !== 0) {
      throw new Error('Expected a disposed source and a fresh transaction log');
    }
    [this.history, previous.history] = [previous.history, this.history];
    [this.branches, previous.branches] = [previous.branches, this.branches];
    [this.commitTracker, previous.commitTracker] = [previous.commitTracker, this.commitTracker];
    previous.transferred = true;
    this.revision = previous.revision;
    this.batchSeq = previous.batchSeq;
    this.lastBatchId = previous.lastBatchId;
    this.events.emit('change', { revision: this.revision });
  }
  private readonly validationRules: ValidationRuleIR[] = [];
  private batchSeq = 0;
  private lastBatchId: string | null = null;
  private revision = 0;

  constructor(
    private readonly dataPlane: SparseDataPlane<TRow>,
    private readonly overlay: PatchOverlay,
    private readonly schema: SchemaRegistry | null = null
  ) {}

  get currentRevision(): number { return this.revision; }
  get activeBranchId(): string { return this.branchDag.activeBranchId; }
  addValidationRule(rule: ValidationRuleIR): void { this.validationRules.push(rule); }
  clearValidationRules(): void { this.validationRules.length = 0; }
  syncPatches(patches: readonly Patch[]): void {
    const branchId = this.branchDag.activeBranchId;
    for (const p of patches) this.undoRedo.syncPatchState(p, branchId);
  }

  private bump(): void { this.revision++; this.events.emit('change', { revision: this.revision }); }

  private stacks(): { undoStack: string[]; redoStack: string[]; lastBatchId: string | null } {
    return { ...this.undoRedo.snapshotStacks(), lastBatchId: this.lastBatchId };
  }

  private nextBatchId(explicit?: string): string {
    if (explicit !== undefined) {
      if (this.undoRedo.hasRecord(explicit)) throw new Error(`Duplicate batchId "${explicit}"`);
      return explicit;
    }
    let candidate = `batch-${++this.batchSeq}`;
    while (this.undoRedo.hasRecord(candidate)) candidate = `batch-${++this.batchSeq}`;
    return candidate;
  }

  /** Atomic two-phase propose: validate all entries against final effective staged rows before mutating. */
  propose(proposals: readonly PatchProposal[], meta: TransactionMeta): ProposeResult {
    const batchId = this.nextBatchId(meta.batchId);
    const timestamp = Date.now();
    const staged = stageProposalBatch(
      this.dataPlane, this.overlay, this.schema, this.validationRules, proposals, meta, batchId, timestamp
    );
    const tx: TransactionRecord = {
      batchId, parentBatchId: this.lastBatchId, branchId: this.branchDag.activeBranchId,
      origin: meta.origin, actor: meta.actor,
      ...(meta.reason ? { reason: meta.reason } : {}),
      timestamp,
      ...(meta.provenance ? { provenance: { ...meta.provenance } } : {}),
      entries: staged.entries, validationIssues: staged.issues, committed: false, reverted: false,
    };
    this.undoRedo.record(tx);
    for (const p of staged.patches) this.overlay.set(p);
    this.lastBatchId = batchId;
    this.events.emit('propose', { batchId, count: staged.patches.length, invalid: staged.invalid });
    this.bump();
    return { batchId, staged: staged.patches.length, invalid: staged.invalid, issues: staged.issues, patches: staged.patches };
  }

  undo(): UndoBatchResult | null {
    const res = this.undoRedo.undo(this.overlay, this.branchDag.activeBranchId);
    if (res) { this.events.emit('revert', res); this.bump(); }
    return res;
  }

  redo(): UndoBatchResult | null {
    const res = this.undoRedo.redo(this.overlay, this.branchDag.activeBranchId);
    if (res) this.bump();
    return res;
  }

  undoBatch(batchId: string, options?: { force?: boolean }): UndoBatchResult {
    const res = this.undoRedo.undoBatch(batchId, this.overlay, options, this.branchDag.activeBranchId);
    this.events.emit('revert', res);
    this.bump();
    return res;
  }

  checkConflicts(serverVersions: ReadonlyMap<string, RowVersion>, serverValues?: ReadonlyMap<string, Record<string, unknown>>): RowId[] {
    const ids = detectVersionConflicts(this.overlay, serverVersions, serverValues);
    if (ids.length > 0) {
      for (const id of ids) this.syncPatches(this.overlay.getRowPatches(id));
      this.events.emit('conflict', { rowIds: ids });
      this.bump();
    }
    return ids;
  }

  prepareCommit(opts?: PrepareCommitOptions): CommitRowPayload[] {
    return this.commitTracker.prepare(this.overlay, this.dataPlane, opts, this.branchDag.activeBranchId);
  }

  applyCommit(result: CommitResult): AppliedCommitSummary {
    const { summary, touched } = this.commitTracker.apply(this.overlay, this.dataPlane, result, this.branchDag.activeBranchId);
    this.syncPatches(touched);
    this.events.emit('commit', summary);
    if (summary.conflictRows > 0) this.events.emit('conflict', { rowIds: result.conflicts.map((c) => c.rowId) });
    this.bump();
    return summary;
  }

  createCheckpoint(label?: string, meta?: Record<string, unknown>): Checkpoint {
    const cp = this.branchDag.createCheckpoint(this.overlay, this.undoRedo.history().length, this.stacks(), label, meta);
    this.events.emit('checkpoint', { id: cp.id, label: cp.label });
    this.bump();
    return cp;
  }

  restoreCheckpoint(checkpointId: string): Checkpoint {
    const cp = this.branchDag.restoreCheckpoint(checkpointId, this.overlay, this.stacks());
    this.undoRedo.restoreStacks({ undoStack: cp.undoStack, redoStack: cp.redoStack });
    this.lastBatchId = cp.lastBatchId;
    this.bump();
    return cp;
  }

  createBranch(name: string, fromCheckpointId?: string): BranchNode {
    const node = this.branchDag.createBranch(name, this.overlay, this.undoRedo.history().length, this.stacks(), fromCheckpointId);
    this.events.emit('branch', { id: node.id, name: node.name });
    this.bump();
    return node;
  }

  checkoutBranch(branchId: string): BranchNode {
    const { node, state } = this.branchDag.checkoutBranch(branchId, this.overlay, this.stacks());
    this.undoRedo.restoreStacks({ undoStack: state?.undoStack ?? [], redoStack: state?.redoStack ?? [] });
    this.lastBatchId = state?.lastBatchId ?? null;
    this.bump();
    return node;
  }

  resetForRestore(activeBranchId: string): void {
    this.validationRules.length = 0;
    this.undoRedo.clear();
    this.commitTracker.clear();
    this.lastBatchId = null;
    this.branchDag.reset(activeBranchId, this.overlay);
  }

  exportAudit(options?: AuditExportOptions): string {
    return exportAuditLog(this.undoRedo.history(), this.schema, options, this.overlay, this.branchDag.activeBranchId);
  }

  dispose(): void { this.disposed = true; this.events.removeAllListeners(); }
}
