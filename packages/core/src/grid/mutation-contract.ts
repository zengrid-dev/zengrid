import type { PatchProposal, RowId, ZenGridEngine } from '@zengrid/engine';
import type { EngineDataAccessor, GridRowInput } from '../data/data-accessor/engine-data-accessor';
import { createViewIndexCache } from './view-index-cache';
import type {
  GridCellMutation,
  GridCoordinateResolver,
  GridCoordinateSpace,
  GridMutationService,
} from './mutation-contract.types';

export type {
  GridCellCoordinate,
  GridCellMutation,
  GridCoordinateResolver,
  GridCoordinateSpace,
  GridMutationMeta,
  GridMutationOrigin,
  GridMutationService,
} from './mutation-contract.types';

export interface CreateGridMutationServiceOptions {
  engine: ZenGridEngine;
  getAccessor: () => EngineDataAccessor;
  getViewIndices: () => number[] | undefined;
}

/**
 * Create the grid-scoped mutation & coordinate contract backed by ZenGridEngine.
 * Materializes only mutated rows lazily into SparseDataPlane.
 */
export function createGridMutationService(
  options: CreateGridMutationServiceOptions
): GridMutationService & { invalidateCoords(): void } {
  const { engine, getAccessor, getViewIndices } = options;
  const viewCache = createViewIndexCache();
  let cachedRowsRef: ReadonlyArray<GridRowInput> | null = null;
  let sourceRowByKey: Map<string, number> | null = null;

  function invalidateCoords(): void {
    viewCache.invalidate();
    cachedRowsRef = null;
    sourceRowByKey = null;
  }

  function getSourceRowIndex(rowId: RowId): number | undefined {
    const indexed = engine.dataPlane.getRowIndex(rowId);
    if (indexed !== undefined) return indexed;
    const accessor = getAccessor();
    const sourceRows = accessor.getSourceRows();
    if (!sourceRows) return undefined;
    if (sourceRows !== cachedRowsRef || !sourceRowByKey) {
      cachedRowsRef = sourceRows;
      sourceRowByKey = new Map<string, number>();
      for (let i = 0; i < sourceRows.length; i++) {
        const candidate = accessor.resolveRowId(i);
        if (candidate !== null) {
          sourceRowByKey.set(engine.getRowKey(candidate), i);
        }
      }
    }
    return sourceRowByKey.get(engine.getRowKey(rowId));
  }

  const coords: GridCoordinateResolver = {
    get columnBindings() { return getAccessor().columnBindings; },
    viewToSourceRow(viewRow: number): number {
      const view = getViewIndices();
      return view && viewRow >= 0 && viewRow < view.length ? view[viewRow] : viewRow;
    },

    sourceToViewRow(sourceRow: number): number {
      return viewCache.toViewIndex(sourceRow, getViewIndices());
    },

    resolveRowId(row: number, space: GridCoordinateSpace = 'source'): RowId | null {
      const sourceRow = space === 'view' ? coords.viewToSourceRow(row) : row;
      return getAccessor().resolveRowId(sourceRow);
    },

    resolveSourceRowById(rowId: RowId): number | undefined {
      return getSourceRowIndex(rowId);
    },

    resolveField(col: number | string): string {
      return getAccessor().resolveField(col);
    },

    resolveColumnIndex(field: string): number {
      return getAccessor().resolveColumnIndex(field);
    },
  };

  function ensureMaterialized(sourceRow: number, rowId: RowId): void {
    const existing = engine.dataPlane.getRecord(rowId);
    if (existing) return;
    const accessor = getAccessor();
    const dataRow = accessor.toDataRow(sourceRow);
    if (!dataRow) return;
    const version = accessor.resolveRowVersion(sourceRow);
    engine.dataPlane.setRow(sourceRow, dataRow, rowId, version);
  }

  function toPatchProposal(mutation: GridCellMutation): PatchProposal {
    const accessor = getAccessor();
    const sourceRow =
      mutation.sourceRow !== undefined
        ? mutation.sourceRow
        : mutation.viewRow !== undefined
          ? coords.viewToSourceRow(mutation.viewRow)
          : undefined;

    const rowId =
      mutation.rowId !== undefined
        ? mutation.rowId
        : sourceRow !== undefined
          ? accessor.resolveRowId(sourceRow)
          : null;

    if (rowId === null) {
      throw new RangeError('GridCellMutation requires a valid rowId, sourceRow, or viewRow');
    }

    const field =
      mutation.field !== undefined
        ? mutation.field
        : mutation.col !== undefined
          ? accessor.resolveField(mutation.col)
          : undefined;

    if (!field) {
      throw new TypeError('GridCellMutation requires either field or col');
    }

    if (accessor.columnBindings.slot(accessor.resolveColumnIndex(field)) === null) {
      throw new TypeError('Cannot write a computed column: ' + field);
    }
    if (sourceRow !== undefined) {
      ensureMaterialized(sourceRow, rowId);
    }

    const baseValue =
      mutation.baseValue !== undefined
        ? mutation.baseValue
        : engine.dataPlane.getValue(rowId, field);
    const baseVersion =
      mutation.baseVersion !== undefined
        ? mutation.baseVersion
        : engine.dataPlane.getVersion(rowId);

    return {
      rowId,
      field,
      proposedValue: mutation.value,
      baseValue,
      ...(baseVersion !== undefined ? { baseVersion } : {}),
      ...(mutation.reason !== undefined ? { reason: mutation.reason } : {}),
      ...(mutation.confidence !== undefined ? { confidence: mutation.confidence } : {}),
      ...(mutation.provenance !== undefined ? { provenance: mutation.provenance } : {}),
    };
  }

  return {
    coords,
    invalidateCoords,
    propose: (mutations, meta) => engine.propose(mutations.map(toPatchProposal), meta),
    proposeCell: (mutation, meta) => engine.propose([toPatchProposal(mutation)], meta),
    acceptBatch: (batchId, reviewerId) => engine.acceptBatch(batchId, reviewerId),
    rejectBatch: (batchId, reviewerId) => engine.rejectBatch(batchId, reviewerId),
    acceptByConfidence: (min, reviewerId) => engine.acceptByConfidence(min, reviewerId),
    undo: () => engine.undo(),
    redo: () => engine.redo(),
    undoBatch: (batchId, opts) => engine.undoBatch(batchId, opts),
    canUndo: () => engine.tx.undoRedo.canUndo,
    canRedo: () => engine.tx.undoRedo.canRedo,
    getHistory: () => engine.tx.undoRedo.history(),
    getBatchRecord: (batchId) => engine.tx.undoRedo.getRecord(batchId),
    prepareCommit: (opts) => engine.prepareCommit(opts),
    applyCommit: (result) => engine.applyCommit(result),
    rebaseRow: (rowId, nextVersion, nextValues) =>
      engine.rebaseRow(rowId, nextVersion, nextValues),
    getEffectiveValue: (rowId, field) => engine.getEffectiveValue(rowId, field),
    getEffectiveCellValue(row, col, space = 'source') {
      const sourceRow = space === 'view' ? coords.viewToSourceRow(row) : row;
      return getAccessor().getValue(sourceRow, col);
    },
  };
}
