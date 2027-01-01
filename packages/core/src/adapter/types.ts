import type { ColumnDef, GridOptions } from '../types';
import type { GridPlugin } from '../reactive/types';
import type { GridExtension } from '../grid/grid-extensions';
import type { GridEvents } from '../events';
import type { Zengrid } from '../grid/grid-core';
import type { EVENT_PROP_MAP } from './event-map';

export type ZenGridEventProps = {
  [E in keyof GridEvents as (typeof EVENT_PROP_MAP)[E]]?: (payload: GridEvents[E]) => void;
};

export type ZenGridProps = ZenGridEventProps & {
  currentPage?: number;
  onPageChange?: GridOptions['onPageChange'];
  sortState?: Readonly<ReturnType<Zengrid['sort']['getState']>>;
  filterState?: Readonly<ReturnType<Zengrid['filter']['getState']>>;
  selection?: Readonly<ReturnType<Zengrid['selection']['getRanges']>>;
  /** Runs after the grid is initialized, including on structural replacements. */
  onReady?: (grid: Zengrid) => void;
  onEngineChange?: Parameters<Zengrid['onEngineChange']>[0];
  onDataReplace?: Parameters<Zengrid['onDataReplace']>[0];
  /** Attach optional managers and dispose them before the grid is destroyed. */
  extensions?: readonly GridExtension[];
  /** Initial rows for a grid that owns its subsequent edits. */
  defaultData?: readonly (readonly unknown[])[];
  spanProvider?: GridOptions['spanProvider'];
  pinProvider?: GridOptions['pinProvider'];
  rowStyleProvider?: GridOptions['rowStyleProvider'];
  cellStyleProvider?: GridOptions['cellStyleProvider'];
  colPinProvider?: GridOptions['colPinProvider'];
  colGroupProvider?: GridOptions['colGroupProvider'];
  fullWidthProvider?: GridOptions['fullWidthProvider'];
  getRowId?: GridOptions['getRowId'];
  getRowVersion?: GridOptions['getRowVersion'];
  /** Row data for frontend mode. Re-applied via `grid.setData` when it changes. */
  data?: readonly (readonly unknown[])[];
  /** Column definitions. Re-applied via `grid.updateOptions` when they change. */
  columns?: ColumnDef[];
  /** Explicit row count. Defaults to `data.length`. */
  rowCount?: number;
  /** Explicit column count. Defaults to `columns.length`, then `data[0].length`. */
  colCount?: number;
  /** Uniform or variable row heights. Defaults to 30. */
  rowHeight?: number | number[];
  /** Uniform or variable column widths. Defaults to 100. */
  colWidth?: number | number[];
  /**
   * Escape hatch: any additional `GridOptions`. Explicit props listed here
   * take precedence over values in this object.
   */
  options?: Partial<GridOptions>;
  /** Plugins installed via `grid.usePlugin` on mount and appended post-mount. */
  plugins?: GridPlugin[];

  // --- Feature props (mapped 1:1 onto GridOptions) ---
  enableSelection?: GridOptions['enableSelection'];
  enableMultiSelection?: GridOptions['enableMultiSelection'];
  selectionType?: GridOptions['selectionType'];
  enableColumnResize?: GridOptions['enableColumnResize'];
  enableColumnDrag?: GridOptions['enableColumnDrag'];
  enableKeyboardNavigation?: GridOptions['enableKeyboardNavigation'];
  enableA11y?: GridOptions['enableA11y'];
  enableCellPooling?: GridOptions['enableCellPooling'];
  hideLastColumnBorder?: GridOptions['hideLastColumnBorder'];

  // --- Mode props ---
  dataMode?: GridOptions['dataMode'];
  onDataRequest?: GridOptions['onDataRequest'];
  onLoadMoreRows?: GridOptions['onLoadMoreRows'];

  // --- Config object props ---
  pagination?: GridOptions['pagination'];
  loading?: GridOptions['loading'];
  infiniteScrolling?: GridOptions['infiniteScrolling'];
  rowHeightMode?: GridOptions['rowHeightMode'];
  rowHeightConfig?: GridOptions['rowHeightConfig'];
  headerHeight?: GridOptions['headerHeight'];
  columnResize?: GridOptions['columnResize'];
  columnDrag?: GridOptions['columnDrag'];
  cellOverflow?: GridOptions['cellOverflow'];
  editing?: GridOptions['editing'];
  autoResize?: GridOptions['autoResize'];
  overscanRows?: GridOptions['overscanRows'];
  overscanCols?: GridOptions['overscanCols'];
  sortIcons?: GridOptions['sortIcons'];
  rendererCache?: GridOptions['rendererCache'];
  theme?: GridOptions['theme'];
  undoRedo?: GridOptions['undoRedo'];
};
