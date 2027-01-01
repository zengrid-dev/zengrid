// Features - Column Groups
export type {
  ColumnGroup,
  ColumnGroupModelConfig,
  ValidationResult,
  GroupNode,
} from '../features/column-groups/types';
export {
  ColumnGroupManager,
  ColumnGroupModel,
  ColumnGroupRenderer,
  createColumnGroupRenderer,
  RendererRegistry as ColumnGroupRendererRegistry,
  globalRendererRegistry as globalColumnGroupRendererRegistry,
  registerRenderer as registerColumnGroupRenderer,
  getRenderer as getColumnGroupRenderer,
  hasRenderer as hasColumnGroupRenderer,
  createRendererRegistry as createColumnGroupRendererRegistry,
} from '../features/column-groups';
export type {
  ColumnGroupRenderParams,
  ColumnGroupRendererOptions,
  IRendererRegistry as IColumnGroupRendererRegistry,
  RendererFactory as ColumnGroupRendererFactory,
} from '../features/column-groups';

// Features - Multi-Column Sorting
export { MultiColumnSorter, SortStateManager } from '../features/sorting';

// Utilities
export { DependencyGraph, EventEmitter } from '../utils';

// Keyboard
export { KeyboardNavigator } from '../keyboard';
export type { KeyboardNavigatorOptions } from '../keyboard';

// Accessibility
export { ARIAManager } from '../a11y';
export type { ARIAManagerOptions } from '../a11y';
export { FocusManager } from '../a11y';
export type { FocusManagerOptions } from '../a11y';
export { ClipboardManager } from '../features/copy-paste/clipboard-manager';
export { AutofillManager } from '../features/autofill';
export type {
  AutofillApplyResult,
  AutofillDirection,
  AutofillGridApplyOptions,
  AutofillPreview,
} from '../features/autofill';
export { CSVExporter } from '../features/export/csv-exporter';
export type { ExportSource } from '../features/export/export-source';

// Reactive Store (Phase 1)
export { GridStore, PipelineRegistry } from '../reactive';
export type {
  StoreKeys,
  WrappedSignal,
  WrappedComputed,
  AsyncState,
  AsyncComputedOptions,
} from '../reactive';

// Async Utilities (Phase 8)
export { yieldToMain, processInChunks } from '../reactive';

// Plugin System (Phase 2)
export type {
  GridPlugin,
  PluginDisposable,
  GridApi as GridApiInterface,
  GridOptionsChange,
  GridOptionsListener,
  GridPluginSetupContext,
} from '../reactive';
export { PluginHost } from '../grid/plugin-host';
export { GridApiImpl } from '../grid/grid-api';

// Undo/Redo
export { UndoRedoManager } from '../features/undo-redo';
export type { UndoRedoManagerOptions } from '../features/undo-redo';
export {
  CellEditCommand,
  BatchCellEditCommand,
  FilterChangeCommand,
  SortChangeCommand,
  GenericCommand,
} from '../features/undo-redo';

// Plugins
export { createCorePlugin, createSortPlugin, createFilterPlugin } from '../plugins';
export type { CorePluginOptions, SortPluginOptions, FilterPluginOptions } from '../plugins';
export { createSelectionPlugin, createEditingPlugin, createUndoRedoPlugin } from '../plugins';
export type {
  SelectionPluginOptions,
  EditingPluginOptions,
  UndoRedoPluginOptions,
} from '../plugins';
export { createKeyboardPlugin } from '../plugins';
export type { KeyboardPluginOptions } from '../plugins';
export { createClipboardPlugin } from '../plugins';
export type { ClipboardPluginOptions } from '../plugins';
export { createDevToolsConnector } from '../plugins';
export type { DevToolsConnectorOptions } from '../plugins';
export { createAsyncSortPlugin, createAsyncFilterPlugin, createFilterUIPlugin } from '../plugins';
export type {
  AsyncSortPluginOptions,
  AsyncFilterPluginOptions,
  FilterUIPluginOptions,
} from '../plugins';
export type {
  FilterPartContext,
  FilterPopupCustomization,
  FilterPopupPart,
} from '../plugins/filter-ui/filter-ui-types';
export { createLifecyclePlugin } from '../plugins';
export type { LifecyclePluginOptions } from '../plugins';
