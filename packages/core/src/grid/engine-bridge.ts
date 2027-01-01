import { ZenGridEngine, type RowId, type RowVersion } from '@zengrid/engine';
import { EventEmitter } from '../events/event-emitter';
import type { DataReplaceSource, GridEngineEvents } from '../events/engine-events';
import { EngineDataAccessor, type GridRowInput } from '../data/data-accessor/engine-data-accessor';
import type { GridStoreImpl } from '../reactive/store';
import type { GridOptions } from '../types';
import { createGridMutationService } from './mutation-contract';
import type { GridEngineBridge, GridEngineSignals } from './engine-bridge.types';
import { untracked } from '../reactive/signal';
import { refreshChangedEngineCells, type PatchRefreshState } from './engine-refresh';
import {
  clearStaleCommittedPatches,
  hasStableRowIdentity,
  resolveIncomingRowId,
  syncEngineStore,
} from './reload-policy';

export type { GridEngineBridge, GridEngineSignals } from './engine-bridge.types';

export interface CreateGridEngineBridgeOptions {
  options: GridOptions;
  store: GridStoreImpl;
  isDestroyed: () => boolean;
}

export function createGridEngineBridge(cfg: CreateGridEngineBridgeOptions): GridEngineBridge {
  const { options, store, isDestroyed } = cfg;
  const userGetRowId = options.getRowId
    ? (row: GridRowInput, index: number): RowId => options.getRowId?.(row, index) ?? index
    : undefined;
  const userGetRowVersion = options.getRowVersion
    ? (row: GridRowInput): RowVersion | undefined => options.getRowVersion?.(row)
    : undefined;
  const engine = new ZenGridEngine({
    instanceId: options.instanceId,
    pageSize: options.dataPageSize,
    maxPages: options.dataMaxPages,
    rowCount: options.rowCount,
    schema: options.schema,
    getRowId: userGetRowId,
    getRowVersion: userGetRowVersion,
  });

  let hasPatches = false;
  let generation = 0;
  let initialized = false;
  let prevPatchKeys = new Map<string, PatchRefreshState>();

  const accessor = new EngineDataAccessor({
    engine,
    columns: options.columns,
    colCount: options.colCount,
    getRowId: userGetRowId,
    getRowVersion: userGetRowVersion,
    hasPatches: () => hasPatches,
  });

  const dataEvents = new EventEmitter<GridEngineEvents>();
  const mutations = createGridMutationService({
    engine,
    getAccessor: () => accessor,
    getViewIndices: () => store.get('rows.viewIndices') as number[] | undefined,
  });

  const s = engine.store;
  const signals: GridEngineSignals = {
    revision: s.revision,
    activeBranchId: s.activeBranchId,
    rowCount: s.rowCount,
    canUndo: s.canUndo,
    canRedo: s.canRedo,
    pendingCount: s.pendingCount,
    acceptedCount: s.acceptedCount,
    rejectedCount: s.rejectedCount,
    errorCount: s.errorCount,
    conflictCount: s.conflictCount,
    committedCount: s.committedCount,
    dirtyRowCount: s.dirtyRowCount,
    isDirty: s.isDirty,
    changes: s.changes,
    proposals: s.proposals,
    errors: s.errors,
    conflicts: s.conflicts,
    checkpoints: s.checkpoints,
    branches: s.branches,
  };

  function emitReplace(
    source: DataReplaceSource,
    data: ReadonlyArray<unknown>,
    pageIndex?: number
  ): void {
    generation++;
    dataEvents.emit('data:replace', {
      source,
      data,
      rowCount: engine.dataPlane.rowCount,
      colCount: accessor.colCount,
      ...(pageIndex !== undefined ? { pageIndex } : {}),
      generation,
    });
  }

  const disposeEffect = engine.store.effect(() => {
    const rev = engine.store.revision.value;
    const list = engine.store.changes.value;
    hasPatches = list.length > 0;
    if (!initialized) {
      initialized = true;
      return;
    }
    dataEvents.emit('engine:change', {
      revision: rev,
      pendingCount: engine.store.pendingCount.peek(),
      acceptedCount: engine.store.acceptedCount.peek(),
      rejectedCount: engine.store.rejectedCount.peek(),
      errorCount: engine.store.errorCount.peek(),
      conflictCount: engine.store.conflictCount.peek(),
      dirtyRowCount: engine.store.dirtyRowCount.peek(),
      canUndo: engine.store.canUndo.peek(),
      canRedo: engine.store.canRedo.peek(),
    });
    if (!isDestroyed()) {
      prevPatchKeys = untracked(() =>
        refreshChangedEngineCells(
          engine,
          store,
          mutations.coords,
          list,
          prevPatchKeys,
          accessor.columnBindings.hasGetters
        )
      );
    }
  });

  const resolveId = (row: GridRowInput, index: number): RowId =>
    resolveIncomingRowId(row, index, userGetRowId);

  return {
    engine,
    changes: engine.changes,
    signals,
    dataEvents,
    mutations,
    accessor,
    setArrayData(data, source) {
      if (engine.dataPlane.getStats().indexedRows > 0) engine.dataPlane.clear();
      mutations.invalidateCoords();
      let overlayChanged = false;
      if (!hasStableRowIdentity(data, Boolean(userGetRowId))) {
        if (engine.changes.getStats().total > 0) {
          engine.changes.clear();
          prevPatchKeys.clear();
          overlayChanged = true;
        }
      } else {
        overlayChanged = clearStaleCommittedPatches(engine, data, resolveId, userGetRowVersion) > 0;
      }
      accessor.setSourceRows(data);
      engine.dataPlane.setRowCount(data.length);
      if (overlayChanged) syncEngineStore(engine);
      emitReplace(source, data);
      return accessor;
    },
    loadPage(pageIndex, rows, totalRowCount) {
      accessor.setSourceRows(null);
      mutations.invalidateCoords();
      if (totalRowCount !== undefined) engine.dataPlane.setRowCount(totalRowCount);
      engine.dataPlane.setPage(pageIndex, rows);
      emitReplace('loadPage', rows, pageIndex);
    },
    discardPage(pageIndex) {
      mutations.invalidateCoords();
      engine.dataPlane.discardPage(pageIndex);
      emitReplace('discardPage', [], pageIndex);
    },
    reloadPage(pageIndex, rows) {
      mutations.invalidateCoords();
      const removed = clearStaleCommittedPatches(engine, rows, resolveId, userGetRowVersion);
      engine.dataPlane.reloadPage(pageIndex, rows);
      if (removed > 0) syncEngineStore(engine);
      emitReplace('reloadPage', rows, pageIndex);
    },
    pinPage: (pageIndex) => engine.dataPlane.pinPage(pageIndex),
    unpinPage: (pageIndex) => engine.dataPlane.unpinPage(pageIndex),
    pinRow: (rowId) => engine.dataPlane.pinRow(rowId),
    syncRowCount(count) {
      if (Number.isInteger(count) && count >= 0) engine.dataPlane.setRowCount(count);
    },
    syncColumns(columns, colCount) {
      accessor.setColumns(columns, colCount);
    },
    dispose() {
      disposeEffect();
      dataEvents.removeAllListeners();
      engine.dispose();
    },
  };
}
