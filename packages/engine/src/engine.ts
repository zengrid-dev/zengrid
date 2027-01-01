import { SparseDataPlane, type SparseDataPlaneOptions } from './data/sparse-data-plane';
import { PatchOverlay } from './patch/patch-overlay';
import type { PatchProposal, SerializedPatchOverlay } from './patch/patch-types';
import { EngineStore, createEngineStore } from './reactive/engine-store';
import { evaluateFilterAst, evaluateRuleExpr } from './rules/rule-evaluator';
import type { RuleIR, TransformRuleIR, ValidationRuleIR } from './rules/rule-types';
import { SchemaRegistry } from './schema/schema-registry';
import type { SchemaDefinition, SchemaDescriptor } from './schema/schema-types';
import type { AuditExportOptions } from './transaction/audit-export';
import { TransactionLog } from './transaction/transaction-log';
import type {
  AppliedCommitSummary, BranchNode, Checkpoint, CommitResult,
  CommitRowPayload, PrepareCommitOptions, ProposeResult, TransactionMeta, UndoBatchResult,
} from './transaction/tx-types';
import { encodeRowKey, type DataRow, type RowId, type RowVersion } from './types';

export interface ZenGridEngineOptions<TRow extends DataRow = DataRow>
  extends SparseDataPlaneOptions<TRow> {
  instanceId?: string;
  schema?: SchemaDefinition;
}

export interface SerializedEngineState {
  readonly version: 1;
  readonly instanceId: string;
  readonly activeBranchId: string;
  readonly overlay: SerializedPatchOverlay;
  readonly rowCount: number;
  readonly rules: readonly RuleIR[];
}

let instanceSeq = 0;

/** Zero-DOM, Worker- & Node-safe tabular kernel combining all nine §10.2 primitives. */
export class ZenGridEngine<TRow extends DataRow = DataRow> {
  readonly instanceId: string;
  readonly schema: SchemaRegistry | null;
  readonly dataPlane: SparseDataPlane<TRow>;
  readonly changes: PatchOverlay;
  readonly tx: TransactionLog<TRow>;
  readonly store: EngineStore;
  private readonly transformRules: TransformRuleIR[] = [];
  private readonly storedRules: RuleIR[] = [];
  private readonly unsubscribeChange: () => void;

  constructor(options: ZenGridEngineOptions<TRow> = {}) {
    this.instanceId = options.instanceId ?? `zg-engine-${++instanceSeq}`;
    this.schema = options.schema ? new SchemaRegistry(options.schema) : null;
    this.changes = new PatchOverlay();
    this.dataPlane = new SparseDataPlane<TRow>({
      ...options,
      isRowDirty: options.isRowDirty ?? ((rowKey) => this.changes.hasDirtyRow(rowKey)),
    });
    this.tx = new TransactionLog<TRow>(this.dataPlane, this.changes, this.schema);
    this.store = createEngineStore(this.instanceId);
    this.dataPlane.setRowCountListener(() => this.syncStore());
    this.unsubscribeChange = this.tx.events.on('change', () => this.syncStore());
    this.syncStore();
  }

  private syncStore(): void {
    this.store.sync({
      revision: this.tx.currentRevision,
      activeBranchId: this.tx.activeBranchId,
      rowCount: this.dataPlane.rowCount,
      canUndo: this.tx.undoRedo.canUndo,
      canRedo: this.tx.undoRedo.canRedo,
      stats: this.changes.getStats(),
      changes: this.changes.list(),
      checkpoints: this.tx.branchDag.listCheckpoints(),
      branches: this.tx.branchDag.listBranches(),
    });
  }

  describeSchema(): SchemaDescriptor | null { return this.schema ? this.schema.describeSchema() : null; }

  registerRule(rule: RuleIR): void {
    this.storedRules.push(rule);
    if (rule.kind === 'validation') this.tx.addValidationRule(rule as ValidationRuleIR);
    else this.transformRules.push(rule);
  }

  runTransformRules(rowIds: readonly RowId[], meta: TransactionMeta): ProposeResult {
    const proposals: PatchProposal[] = [];
    for (const rowId of rowIds) {
      const record = this.dataPlane.getRecord(rowId);
      if (!record) continue;
      for (const rule of this.transformRules) {
        if (rule.when && !evaluateFilterAst(rule.when, record.data)) continue;
        proposals.push({
          rowId, field: rule.targetField, proposedValue: evaluateRuleExpr(rule.expr, record.data),
          baseValue: record.data[rule.targetField], baseVersion: record.version, reason: rule.name,
        });
      }
    }
    return this.propose(proposals, meta);
  }

  propose(proposals: readonly PatchProposal[], meta: TransactionMeta): ProposeResult { return this.tx.propose(proposals, meta); }

  acceptBatch(batchId: string, reviewerId?: string): number {
    const count = this.changes.acceptBatch(batchId, reviewerId);
    if (count > 0) { this.tx.syncPatches(this.changes.getBatchPatches(batchId)); this.syncStore(); }
    return count;
  }

  rejectBatch(batchId: string, reviewerId?: string): number {
    const count = this.changes.rejectBatch(batchId, reviewerId);
    if (count > 0) { this.tx.syncPatches(this.changes.getBatchPatches(batchId)); this.syncStore(); }
    return count;
  }

  acceptByConfidence(minConfidence: number, reviewerId?: string): number {
    const count = this.changes.acceptByConfidence(minConfidence, reviewerId);
    if (count > 0) { this.tx.syncPatches(this.changes.list()); this.syncStore(); }
    return count;
  }

  undo(): UndoBatchResult | null { return this.tx.undo(); }
  redo(): UndoBatchResult | null { return this.tx.redo(); }
  undoBatch(batchId: string, options?: { force?: boolean }): UndoBatchResult { return this.tx.undoBatch(batchId, options); }

  checkConflicts(serverVersions: ReadonlyMap<string, RowVersion>, serverValues?: ReadonlyMap<string, Record<string, unknown>>): RowId[] {
    return this.tx.checkConflicts(serverVersions, serverValues);
  }

  prepareCommit(opts?: PrepareCommitOptions): CommitRowPayload[] {
    return this.tx.prepareCommit(opts);
  }

  applyCommit(result: CommitResult): AppliedCommitSummary { return this.tx.applyCommit(result); }

  rebaseRow(rowId: RowId, nextBaseVersion: RowVersion, nextRowValues?: Record<string, unknown>): number {
    this.dataPlane.setVersion(rowId, nextBaseVersion);
    const updated = this.changes.rebaseRow(rowId, nextBaseVersion, nextRowValues);
    if (updated > 0) { this.tx.syncPatches(this.changes.getRowPatches(rowId)); this.syncStore(); }
    return updated;
  }

  createCheckpoint(label?: string, meta?: Record<string, unknown>): Checkpoint { return this.tx.createCheckpoint(label, meta); }
  restoreCheckpoint(checkpointId: string): Checkpoint { return this.tx.restoreCheckpoint(checkpointId); }
  createBranch(name: string, fromCheckpointId?: string): BranchNode { return this.tx.createBranch(name, fromCheckpointId); }
  checkoutBranch(branchId: string): BranchNode { return this.tx.checkoutBranch(branchId); }
  exportAudit(options?: AuditExportOptions): string { return this.tx.exportAudit(options); }

  getEffectiveValue(rowId: RowId, field: string): unknown {
    return this.changes.getEffectiveValue(rowId, field, this.dataPlane.getValue(rowId, field));
  }

  getRowKey(rowId: RowId): string { return encodeRowKey(rowId); }

  serialize(): SerializedEngineState {
    return {
      version: 1, instanceId: this.instanceId, activeBranchId: this.tx.activeBranchId,
      overlay: this.changes.serialize(), rowCount: this.dataPlane.rowCount, rules: [...this.storedRules],
    };
  }

  restore(snapshot: SerializedEngineState): void {
    this.dataPlane.setRowCount(snapshot.rowCount);
    this.changes.restore(snapshot.overlay);
    this.tx.resetForRestore(snapshot.activeBranchId);
    this.storedRules.length = 0;
    this.transformRules.length = 0;
    for (const rule of snapshot.rules) this.registerRule(rule);
    this.syncStore();
  }

  dispose(): void {
    this.dataPlane.setRowCountListener(undefined);
    this.unsubscribeChange();
    this.tx.dispose();
    this.store.dispose();
  }
}
