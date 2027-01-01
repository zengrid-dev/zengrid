import type {
  PatchOrigin,
  PatchStatus,
  RowId,
  RowVersion,
  ValidationIssue,
} from '../types';

/** Optional compliance & AI provenance metadata carried on a patch. */
export interface PatchProvenanceMeta {
  readonly modelVersion?: string;
  readonly promptHash?: string;
  readonly reviewerId?: string;
  readonly sourceRef?: string;
  readonly tags?: readonly string[];
}

/** Input patch proposal passed to TransactionLog.propose() or PatchOverlay.set(). */
export interface PatchProposal {
  readonly rowId: RowId;
  readonly field: string;
  readonly proposedValue: unknown;
  readonly baseValue?: unknown;
  readonly baseVersion?: RowVersion;
  readonly reason?: string;
  readonly confidence?: number;
}

/** Full stored Patch record keyed by canonical (rowKey, field). */
export interface Patch {
  readonly rowId: RowId;
  readonly rowKey: string;
  readonly field: string;
  readonly baseValue: unknown;
  readonly proposedValue: unknown;
  readonly origin: PatchOrigin;
  readonly actor: string;
  readonly reason?: string;
  readonly confidence?: number;
  status: PatchStatus;
  baseVersion?: RowVersion;
  readonly batchId: string;
  errors?: readonly ValidationIssue[];
  conflict?: {
    readonly expectedVersion?: RowVersion;
    readonly actualVersion?: RowVersion;
    readonly serverValue?: unknown;
  };
  retryCount?: number;
  readonly timestamp: number;
  readonly meta?: PatchProvenanceMeta;
}

/** Filter predicate for querying PatchOverlay entries. */
export interface PatchFilter {
  readonly rowId?: RowId;
  readonly rowKey?: string;
  readonly field?: string;
  readonly batchId?: string;
  readonly origin?: PatchOrigin;
  readonly status?: PatchStatus | readonly PatchStatus[];
  readonly minConfidence?: number;
}

/** Aggregate counters exposed by PatchOverlay and reactive store. */
export interface PatchStats {
  readonly total: number;
  readonly pending: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly error: number;
  readonly conflict: number;
  readonly committed: number;
  readonly dirtyRowCount: number;
}

/** JSON-serializable snapshot of PatchOverlay state. */
export interface SerializedPatchOverlay {
  readonly version: 1;
  readonly patches: readonly Patch[];
}
