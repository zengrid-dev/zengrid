/**
 * ZenGrid Core - Community Edition
 * High-performance data grid library
 *
 * @packageDocumentation
 */

// Core types
export * from './types';
export * as gridAdapter from './adapter';
export * from './adapter/diff-snapshot';
export type {
  FilterAst,
  FilterAstNode,
  FilterAstTarget,
  FilterValueType,
  QueryPaginationState,
  QueryState,
} from './types';

// Data structures (re-exported from shared)
export { SparseMatrix } from '@zengrid/shared';
export type { SparseMatrixOptions, ReadonlySparseMatrix } from '@zengrid/shared';

export { ColumnStore } from '@zengrid/shared';
export type {
  ColumnStoreOptions,
  ColumnDefinition,
  ColumnType,
  AggregateOperation,
  AggregationResult,
} from '@zengrid/shared';

export * from './public/rendering';
export type { CellPosition } from './public/rendering';
export * from './public/features';
export * from './public/editors';
export * from './public/plugins';

export { createGridExtensions, type GridExtension } from './grid/grid-extensions';
export * from './grid/grid-plugins';
export { captureGridView, compatibleColumns } from './grid/grid-view';

// Grid Namespaced APIs
export type { SortApi } from './grid/api';
export type { FilterApi } from './grid/api';
export type { EditingApi } from './grid/api';
export type { SelectionApi } from './grid/api';
export type { UndoRedoApi, UndoRedoChange } from './grid/api';
export type { PaginationApi } from './grid/api';
export type { ColumnApi } from './grid/api';
export type { ScrollApi } from './grid/api';
export type { StateApi } from './grid/api';
export type { ExportApi } from './grid/api';
export type { RowsApi } from './grid/api';
export type { AutofillApi, GridAutofillApplyOptions } from './grid/api';

// Engine-backed data accessor, events, signals, and mutation contract
export {
  EngineDataAccessor,
  createEngineDataAccessor,
  createRowSnapshot,
} from './data/data-accessor';
export type { EngineDataAccessorOptions, GridRowInput } from './data/data-accessor';
export { createGridEngineBridge, createGridMutationService } from './grid/index';
export type {
  GridEngineBridge,
  GridEngineSignals,
  CreateGridEngineBridgeOptions,
  GridCellCoordinate,
  GridCellMutation,
  GridCoordinateResolver,
  GridCoordinateSpace,
  GridMutationMeta,
  GridMutationOrigin,
  GridMutationService,
  CreateGridMutationServiceOptions,
} from './grid/index';
export type {
  DataReplaceSource,
  DataReplaceEvent,
  EngineChangeEvent,
  GridEngineEvents,
  GridAllEvents,
} from './events';

// Theming System
export type {
  ZenGridTheme,
  PartialTheme,
  ThemeColors,
  ThemeTypography,
  ThemeSpacing,
  ThemeBorders,
  ThemeShadows,
  ThemeTransitions,
} from './theming';
export {
  applyTheme,
  removeTheme,
  themeToCSSVariables,
  registerTheme,
  getTheme,
  hasTheme,
  listThemes,
  getAllThemes,
  unregisterTheme,
  ThemeBuilder,
  createTheme,
  lighten,
  darken,
  alpha,
  lightTheme,
  darkTheme,
  materialTheme,
  githubTheme,
  nordTheme,
  draculaTheme,
  oneDarkTheme,
  solarizedTheme,
} from './theming';

// Version
export const VERSION = '1.7.0';
