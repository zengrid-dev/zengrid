// Data layer
export type { DataAccessor } from '../data/data-accessor';
export type { IndexMap, IndexMapOptions } from '../data/index-map';
export { createIndexMap, createIdentityIndexMap } from '../data/index-map';

// Features - Sorting
export type { RowSorter, SortOptions, NullPosition } from '../features/sorting';
export { SingleColumnSorter } from '../features/sorting';

// Features - Column Resize
export type {
  ColumnConstraints,
  ColumnResizeOptions,
  ResizeState,
  ResizeZoneResult,
  AutoFitCalculatorOptions,
} from '../features/column-resize';
export {
  ColumnResizeManager,
  AutoFitCalculator,
  ResizeHandleRenderer,
  ResizePreview,
} from '../features/column-resize';

// Features - Column Drag (Drag-and-drop reordering)
export type {
  DragState,
  DragEvent,
  DropPosition,
  ColumnDragOptions,
  AutoScrollOptions,
  DragStateSnapshot,
  DropZoneResult,
  BeforeDragEvent,
  DuringDragEvent,
  AfterDragEvent,
  ColumnDragEvents,
} from '../features/column-drag';
export {
  ColumnDragManager,
  DragVisualFeedback,
  DragKeyboardHandler,
  DragTouchHandler,
  ColumnDragCommand,
} from '../features/column-drag';

// Features - Column Model (Reactive column state management)
export { ColumnModel } from '../features/columns';
export { ColumnReorderPlugin, ColumnPinPlugin, ColumnVisibilityPlugin } from '../features/columns';
export type {
  ColumnState,
  ColumnEvent,
  ColumnEventType,
  ColumnPinPosition,
  ColumnBatchUpdate,
} from '../features/columns';

// Features - Viewport (Reactive scroll and viewport state)
export { ScrollModel, ViewportModel } from '../features/viewport';
export type {
  ScrollState,
  ViewportState,
  ScrollEvent,
  ScrollEventType,
  ViewportEvent,
  ViewportEventType,
} from '../features/viewport';

// Selection utilities
export {
  normalizeRange,
  mergeRanges,
  containsCell,
  rangesIntersect,
} from '../selection/range-utils';
export { createHitTester } from '../selection/hit-tester';

// Main Grid class
export { Zengrid } from '../grid/index';

// Grid Events
export type { GridEvents } from '../events/grid-events';
