import type { Patch, PatchProvenanceMeta, SerializedPatchOverlay } from '../patch/patch-types';
import type { PatchOrigin, PatchStatus, RowId, RowVersion, ValidationIssue } from '../types';

/** Metadata passed to TransactionLog.propose(). */
export interface TransactionMeta {
  readonly batchId?: string;
  readonly origin: PatchOrigin;
  readonly actor: string;
  readonly reason?: string;
  readonly autoAccept?: boolean;
  readonly provenance?: PatchProvenanceMeta;
}

/** Immutable entry capturing a cell transition for semantic undo/redo and audit. */
export interface TransactionEntry {
  readonly rowId: RowId;
  readonly rowKey: string;
  readonly field: string;
  readonly previousValue: unknown;
  readonly nextValue: unknown;
  readonly previousPatch: Patch | null;
  readonly nextPatch: Patch;
  readonly baseVersion?: RowVersion;
}

/** Recorded batch inside TransactionLog. */
export interface TransactionRecord {
  readonly batchId: string;
  readonly parentBatchId: string | null;
  readonly branchId: string;
  readonly origin: PatchOrigin;
  readonly actor: string;
  readonly reason?: string;
  readonly timestamp: number;
  readonly provenance?: PatchProvenanceMeta;
  readonly entries: readonly TransactionEntry[];
  readonly validationIssues: readonly ValidationIssue[];
  committed: boolean;
  reverted: boolean;
}

/** Result returned by propose(). */
export interface ProposeResult {
  readonly batchId: string;
  readonly staged: number;
  readonly invalid: number;
  readonly issues: readonly ValidationIssue[];
  readonly patches: readonly Patch[];
}

/** Result returned by semantic undo()/redo()/undoBatch(). */
export interface UndoBatchResult {
  readonly batchId: string;
  readonly applied: number;
  readonly conflicts: readonly {
    readonly rowId: RowId;
    readonly rowKey: string;
    readonly field: string;
    readonly currentBatchId: string;
  }[];
}

/** Options for TransactionLog.prepareCommit() / ZenGridEngine.prepareCommit(). */
export interface PrepareCommitOptions {
  readonly statuses?: readonly ('pending' | 'accepted')[];
  readonly rowIds?: readonly RowId[];
  /** Include cells from prior retryable commit failures (default: true when statuses omitted). */
  readonly retryFailed?: boolean;
}

/** Per-row commit payload prepared for server optimistic-concurrency writes. */
export interface CommitRowPayload {
  /** Correlation token linking this submission to the matching applyCommit() reply. */
  readonly commitId?: string;
  readonly rowId: RowId;
  readonly rowKey: string;
  readonly baseVersion?: RowVersion;
  readonly changes: Record<string, unknown>;
  readonly patchCount: number;
}

/** Server response item for partial-failure per-row commit protocol. */
export interface CommitResult {
  /** Optional correlation token returned from CommitRowPayload.commitId. */
  readonly commitId?: string;
  readonly succeeded: readonly {
    readonly rowId: RowId;
    readonly newVersion: RowVersion;
  }[];
  readonly failed: readonly {
    readonly rowId: RowId;
    readonly message: string;
    readonly code?: string;
    readonly retryable?: boolean;
  }[];
  readonly conflicts: readonly {
    readonly rowId: RowId;
    readonly expectedVersion?: RowVersion;
    readonly actualVersion?: RowVersion;
    readonly serverValues?: Record<string, unknown>;
  }[];
}

/** Result of applying a CommitResult against PatchOverlay and SparseDataPlane. */
export interface AppliedCommitSummary {
  readonly committedRows: number;
  readonly failedRows: number;
  readonly conflictRows: number;
  readonly retryableRowIds: readonly RowId[];
}

/** Checkpoint snapshot pointer for time travel. */
export interface Checkpoint {
  readonly id: string;
  readonly label: string;
  readonly branchId: string;
  readonly parentCheckpointId: string | null;
  readonly txCursor: number;
  readonly timestamp: number;
  readonly meta?: Record<string, unknown>;
  readonly overlaySnapshot: SerializedPatchOverlay;
  readonly undoStack: readonly string[];
  readonly redoStack: readonly string[];
  readonly lastBatchId: string | null;
}

/** DAG branch node for isolated "what-if" edits. */
export interface BranchNode {
  readonly id: string;
  readonly name: string;
  readonly parentBranchId: string | null;
  readonly baseCheckpointId: string | null;
  readonly createdAt: number;
}

/** Compliance audit record exported as JSON or NDJSON. */
export interface AuditRecord {
  readonly batchId: string;
  readonly branchId: string;
  readonly rowId: RowId;
  readonly rowKey: string;
  readonly field: string;
  readonly baseValue: unknown;
  readonly proposedValue: unknown;
  readonly finalValue: unknown;
  readonly origin: PatchOrigin;
  readonly actor: string;
  readonly status: PatchStatus;
  readonly reverted?: boolean;
  readonly reason?: string;
  readonly confidence?: number;
  readonly modelVersion?: string;
  readonly promptHash?: string;
  readonly reviewerId?: string;
  readonly baseVersion?: RowVersion;
  readonly timestamp: number;
}

/** Engine event map emitted via @zengrid/shared EventEmitter. */
export interface EngineEvents {
  propose: { batchId: string; count: number; invalid: number };
  commit: AppliedCommitSummary;
  revert: UndoBatchResult;
  conflict: { rowIds: readonly RowId[] };
  checkpoint: { id: string; label: string };
  branch: { id: string; name: string };
  change: { revision: number };
}
