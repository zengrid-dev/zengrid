import type { Zengrid } from '../grid/grid-core';

type SignalValue<S> = S extends { peek(): infer T } ? T : never;

/** Patch record type derived directly from `Zengrid['signals']['changes']`. */
export type GridPatch = SignalValue<Zengrid['signals']['changes']>[number];

/** Structured base vs. proposed edit entry exposed by `useGridDiff`. */
export interface GridDiffEntry {
  readonly rowId: GridPatch['rowId'];
  readonly rowKey: string;
  readonly field: string;
  readonly baseValue: unknown;
  readonly proposedValue: unknown;
  readonly status: GridPatch['status'];
  readonly origin: GridPatch['origin'];
  readonly actor: string;
  readonly batchId: string;
  readonly timestamp: number;
  readonly reason?: string;
  readonly confidence?: number;
  readonly hasError: boolean;
  readonly hasConflict: boolean;
}

/** Referentially stable snapshot of engine patch diff state. */
export interface GridDiffSnapshot {
  readonly revision: number;
  readonly isDirty: boolean;
  readonly totalCount: number;
  readonly dirtyRowCount: number;
  readonly pendingCount: number;
  readonly acceptedCount: number;
  readonly rejectedCount: number;
  readonly errorCount: number;
  readonly conflictCount: number;
  readonly committedCount: number;
  readonly entries: readonly GridDiffEntry[];
  readonly dirtyRowKeys: readonly string[];
}

export const EMPTY_PATCHES: readonly GridPatch[] = Object.freeze([]);
const EMPTY_ENTRIES: readonly GridDiffEntry[] = Object.freeze([]);
const EMPTY_KEYS: readonly string[] = Object.freeze([]);

export const EMPTY_DIFF_SNAPSHOT: GridDiffSnapshot = Object.freeze({
  revision: 0,
  isDirty: false,
  totalCount: 0,
  dirtyRowCount: 0,
  pendingCount: 0,
  acceptedCount: 0,
  rejectedCount: 0,
  errorCount: 0,
  conflictCount: 0,
  committedCount: 0,
  entries: EMPTY_ENTRIES,
  dirtyRowKeys: EMPTY_KEYS,
});

/**
 * Pure builder turning raw engine patches + revision into a frozen diff
 * snapshot with exact status and dirty-row counts.
 */
export function buildGridDiffSnapshot(
  patches: readonly GridPatch[],
  revision: number
): GridDiffSnapshot {
  if (patches.length === 0 && revision === 0) {
    return EMPTY_DIFF_SNAPSHOT;
  }

  let pendingCount = 0;
  let acceptedCount = 0;
  let rejectedCount = 0;
  let errorCount = 0;
  let conflictCount = 0;
  let committedCount = 0;

  const dirtyRowSet = new Set<string>();
  const entries: GridDiffEntry[] = [];

  for (const patch of patches) {
    switch (patch.status) {
      case 'pending':
        pendingCount++;
        dirtyRowSet.add(patch.rowKey);
        break;
      case 'accepted':
        acceptedCount++;
        dirtyRowSet.add(patch.rowKey);
        break;
      case 'rejected':
        rejectedCount++;
        break;
      case 'error':
        errorCount++;
        dirtyRowSet.add(patch.rowKey);
        break;
      case 'conflict':
        conflictCount++;
        dirtyRowSet.add(patch.rowKey);
        break;
      case 'committed':
        committedCount++;
        break;
    }

    const entry: GridDiffEntry = Object.freeze({
      rowId: patch.rowId,
      rowKey: patch.rowKey,
      field: patch.field,
      baseValue: patch.baseValue,
      proposedValue: patch.proposedValue,
      status: patch.status,
      origin: patch.origin,
      actor: patch.actor,
      batchId: patch.batchId,
      timestamp: patch.timestamp,
      ...(patch.reason !== undefined ? { reason: patch.reason } : {}),
      ...(patch.confidence !== undefined ? { confidence: patch.confidence } : {}),
      hasError: patch.status === 'error' || (patch.errors?.length ?? 0) > 0,
      hasConflict: patch.status === 'conflict' || patch.conflict !== undefined,
    });
    entries.push(entry);
  }

  const dirtyRowKeys = Object.freeze(Array.from(dirtyRowSet));
  return Object.freeze({
    revision,
    isDirty: dirtyRowKeys.length > 0,
    totalCount: patches.length,
    dirtyRowCount: dirtyRowKeys.length,
    pendingCount,
    acceptedCount,
    rejectedCount,
    errorCount,
    conflictCount,
    committedCount,
    entries: Object.freeze(entries),
    dirtyRowKeys,
  });
}
