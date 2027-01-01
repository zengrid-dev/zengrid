import type { GridEvents } from './grid-events';

/** Origin of a grid dataset replacement (used instead of monkey-patching setData). */
export type DataReplaceSource =
  | 'setData'
  | 'loadPage'
  | 'reloadPage'
  | 'discardPage'
  | 'dataPlugin'
  | 'infiniteScroll'
  | 'clear';

/** Typed payload emitted whenever the grid's backing dataset is replaced or paged. */
export interface DataReplaceEvent {
  readonly source: DataReplaceSource;
  readonly data: ReadonlyArray<unknown>;
  readonly rowCount: number;
  readonly colCount: number;
  readonly pageIndex?: number;
  readonly generation: number;
}

/** Summary payload emitted whenever the per-grid ZenGridEngine overlay/tx state changes. */
export interface EngineChangeEvent {
  readonly revision: number;
  readonly pendingCount: number;
  readonly acceptedCount: number;
  readonly rejectedCount: number;
  readonly errorCount: number;
  readonly conflictCount: number;
  readonly dirtyRowCount: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/**
 * Extended engine-backed events kept separate from `GridEvents` so existing
 * exhaustive `Record<keyof GridEvents, ...>` wrapper maps remain compatible.
 */
export interface GridEngineEvents {
  'data:replace': DataReplaceEvent;
  'engine:change': EngineChangeEvent;
}

/** Combined event map for consumers subscribing to both legacy and engine events. */
export type GridAllEvents = GridEvents & GridEngineEvents;
