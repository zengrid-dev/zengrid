import type { ReadonlySignal } from '@preact/signals-core';
import type {
  BranchNode,
  Checkpoint,
  DataRow,
  Patch,
  PatchOverlay,
  RowId,
  ZenGridEngine,
} from '@zengrid/engine';
import type { EventEmitter } from '../events/event-emitter';
import type { DataReplaceSource, GridEngineEvents } from '../events/engine-events';
import type {
  EngineDataAccessor,
  GridRowInput,
} from '../data/data-accessor/engine-data-accessor';
import type { GridMutationService } from './mutation-contract';

/** Read-only reactive signal handles exposed per grid instance from ZenGridEngine. */
export interface GridEngineSignals {
  readonly revision: ReadonlySignal<number>;
  readonly activeBranchId: ReadonlySignal<string>;
  readonly rowCount: ReadonlySignal<number>;
  readonly canUndo: ReadonlySignal<boolean>;
  readonly canRedo: ReadonlySignal<boolean>;
  readonly pendingCount: ReadonlySignal<number>;
  readonly acceptedCount: ReadonlySignal<number>;
  readonly rejectedCount: ReadonlySignal<number>;
  readonly errorCount: ReadonlySignal<number>;
  readonly conflictCount: ReadonlySignal<number>;
  readonly committedCount: ReadonlySignal<number>;
  readonly dirtyRowCount: ReadonlySignal<number>;
  readonly isDirty: ReadonlySignal<boolean>;
  readonly changes: ReadonlySignal<readonly Patch[]>;
  readonly proposals: ReadonlySignal<readonly Patch[]>;
  readonly errors: ReadonlySignal<readonly Patch[]>;
  readonly conflicts: ReadonlySignal<readonly Patch[]>;
  readonly checkpoints: ReadonlySignal<readonly Checkpoint[]>;
  readonly branches: ReadonlySignal<readonly BranchNode[]>;
}

export interface GridEngineBridge {
  readonly engine: ZenGridEngine;
  readonly changes: PatchOverlay;
  readonly signals: GridEngineSignals;
  readonly dataEvents: EventEmitter<GridEngineEvents>;
  readonly mutations: GridMutationService & { invalidateCoords(): void };
  readonly accessor: EngineDataAccessor;
  setArrayData(data: ReadonlyArray<GridRowInput>, source: DataReplaceSource): EngineDataAccessor;
  loadPage(pageIndex: number, rows: readonly DataRow[], totalRowCount?: number): void;
  discardPage(pageIndex: number): void;
  reloadPage(pageIndex: number, rows: readonly DataRow[]): void;
  pinPage(pageIndex: number): void;
  unpinPage(pageIndex: number): void;
  pinRow(rowId: RowId): boolean;
  syncRowCount(count: number): void;
  syncColumns(columns?: readonly import('../types').ColumnDef[], colCount?: number): void;
  dispose(): void;
}
