// ─── Re-export Sorting ──────────────────────────────────────────────────────

export { SingleColumnSorter, MultiColumnSorter, SortStateManager } from '@zengrid/core';

export type { SortOptions, NullPosition } from '@zengrid/core';

// ─── Re-export Column Features ──────────────────────────────────────────────

export {
  ColumnModel,
  ColumnReorderPlugin,
  ColumnPinPlugin,
  ColumnVisibilityPlugin,
  ColumnResizeManager,
  AutoFitCalculator,
  ResizeHandleRenderer,
  ResizePreview,
  ColumnDragManager,
  DragVisualFeedback,
  DragKeyboardHandler,
  DragTouchHandler,
  ColumnDragCommand,
  ColumnGroupManager,
  ColumnGroupModel,
  ColumnGroupRenderer,
  createColumnGroupRenderer,
} from '@zengrid/core';

export type {
  ColumnState,
  ColumnEvent,
  ColumnEventType,
  ColumnPinPosition,
  ColumnBatchUpdate,
  ColumnConstraints,
  ColumnResizeOptions,
  ResizeState,
  ResizeZoneResult,
  AutoFitCalculatorOptions,
  DragState,
  DragEvent,
  DropPosition,
  ColumnDragOptions,
  AutoScrollOptions,
  DragStateSnapshot,
  DropZoneResult,
  ColumnDragEvents,
  ColumnGroup,
  ColumnGroupModelConfig,
  ColumnGroupRenderParams,
  ColumnGroupRendererOptions,
} from '@zengrid/core';

// ─── Re-export Viewport & Scroll ────────────────────────────────────────────

export { ScrollModel, ViewportModel } from '@zengrid/core';

export type {
  ScrollState,
  ViewportState,
  ScrollEvent,
  ScrollEventType,
  ViewportEvent,
  ViewportEventType,
} from '@zengrid/core';

// ─── Re-export Selection Utilities ──────────────────────────────────────────

export {
  normalizeRange,
  mergeRanges,
  containsCell,
  rangesIntersect,
  createHitTester,
} from '@zengrid/core';

// ─── Re-export DateTime Utilities ───────────────────────────────────────────

export {
  setDatetimeTheme,
  setDatetimeThemeConfig,
  parseDate,
  parseTime,
  parseDateTime,
  formatDate,
  formatDateForDisplay,
  formatTime,
  formatDateTime,
  formatDateRange,
  isValidDate,
  isDateInRange,
} from '@zengrid/core';

export type { DatetimeTheme } from '@zengrid/core';

// ─── Re-export Keyboard & Accessibility ─────────────────────────────────────

export { KeyboardNavigator, ARIAManager, FocusManager } from '@zengrid/core';

export type {
  KeyboardNavigatorOptions,
  ARIAManagerOptions,
  FocusManagerOptions,
} from '@zengrid/core';

// ─── Re-export Data & Utilities ─────────────────────────────────────────────

export {
  SparseMatrix,
  ColumnStore,
  createIndexMap,
  createIdentityIndexMap,
  ClipboardManager,
  CSVExporter,
  DependencyGraph,
  EventEmitter,
  GridStore as CoreGridStore,
  PipelineRegistry,
} from '@zengrid/core';

export type {
  SparseMatrixOptions,
  ReadonlySparseMatrix,
  ColumnStoreOptions,
  ColumnDefinition,
  ColumnType,
  AggregateOperation,
  AggregationResult,
  IndexMap,
  IndexMapOptions,
  DataAccessor,
  StoreKeys,
  WrappedSignal,
  WrappedComputed,
  AsyncState,
  AsyncComputedOptions,
} from '@zengrid/core';

// ─── Re-export Grid API Types ───────────────────────────────────────────────

export type {
  SortApi,
  FilterApi,
  PaginationApi,
  ColumnApi,
  ScrollApi,
  StateApi,
  ExportApi,
  EditingApi,
  SelectionApi,
  UndoRedoApi,
} from '@zengrid/core';
