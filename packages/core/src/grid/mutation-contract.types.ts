import type {
  AppliedCommitSummary,
  CommitResult,
  CommitRowPayload,
  PatchOrigin,
  PatchProvenanceMeta,
  ProposeResult,
  RowId,
  RowVersion,
  TransactionMeta,
  TransactionRecord,
  UndoBatchResult,
} from '@zengrid/engine';

export type GridCoordinateSpace = 'view' | 'source';
export type GridMutationOrigin = PatchOrigin;
export type GridMutationMeta = TransactionMeta;

export interface GridCellCoordinate {
  readonly row: number;
  readonly col: number;
  readonly space?: GridCoordinateSpace;
}

/**
 * Central typed cell mutation payload routed through ZenGridEngine.
 * Next-turn plugins (editing, clipboard, autofill, undo, enterprise) call this
 * instead of mutating raw backing arrays directly.
 */
export interface GridCellMutation {
  readonly rowId?: RowId;
  readonly sourceRow?: number;
  readonly viewRow?: number;
  readonly col?: number;
  readonly field?: string;
  readonly value: unknown;
  readonly baseValue?: unknown;
  readonly baseVersion?: RowVersion;
  readonly reason?: string;
  readonly confidence?: number;
  readonly provenance?: PatchProvenanceMeta;
}

export interface GridCoordinateResolver {
  /** Maps logical columns to positional slots for array-backed edits. */
  readonly columnBindings?: {
    readonly storedSlots?: readonly number[];
    slot(index: number): number | null;
    column(slot: number): number | undefined;
  };
  viewToSourceRow(viewRow: number): number;
  sourceToViewRow(sourceRow: number): number;
  resolveRowId(row: number, space?: GridCoordinateSpace): RowId | null;
  resolveSourceRowById(rowId: RowId): number | undefined;
  resolveField(col: number | string): string;
  resolveColumnIndex(field: string): number;
}

export interface GridMutationService {
  readonly coords: GridCoordinateResolver;
  propose(mutations: readonly GridCellMutation[], meta: GridMutationMeta): ProposeResult;
  proposeCell(mutation: GridCellMutation, meta: GridMutationMeta): ProposeResult;
  acceptBatch(batchId: string, reviewerId?: string): number;
  rejectBatch(batchId: string, reviewerId?: string): number;
  acceptByConfidence(minConfidence: number, reviewerId?: string): number;
  undo(): UndoBatchResult | null;
  redo(): UndoBatchResult | null;
  undoBatch(batchId: string, options?: { force?: boolean }): UndoBatchResult;
  canUndo(): boolean;
  canRedo(): boolean;
  getHistory(): readonly TransactionRecord[];
  getBatchRecord(batchId: string): TransactionRecord | undefined;
  prepareCommit(opts?: {
    statuses?: readonly ('pending' | 'accepted')[];
    rowIds?: readonly RowId[];
  }): CommitRowPayload[];
  applyCommit(result: CommitResult): AppliedCommitSummary;
  rebaseRow(
    rowId: RowId,
    nextBaseVersion: RowVersion,
    nextRowValues?: Record<string, unknown>
  ): number;
  getEffectiveValue(rowId: RowId, field: string): unknown;
  getEffectiveCellValue(row: number, col: number | string, space?: GridCoordinateSpace): unknown;
}
