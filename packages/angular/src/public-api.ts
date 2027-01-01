// Components
export { ZenGridComponent } from './lib/components/zen-grid.component';
export { ZenColumnComponent } from './lib/components/zen-column.component';
export type { HeaderRendererRegistration } from './lib/components/zen-column.component';
export type { GridDataStatus, ZenGridReactiveSignals } from './lib/components/zen-grid-signals';

// Directives
export { ZenCellTemplateDirective } from './lib/directives/zen-cell-template.directive';
export { ZenEditorTemplateDirective } from './lib/directives/zen-editor-template.directive';
export { ZenHeaderTemplateDirective } from './lib/directives/zen-header-template.directive';
export { ZenGridValueAccessorDirective } from './lib/directives/zen-grid-value-accessor.directive';

// Services
export { TemplateBridgeService } from './lib/services/template-bridge.service';
export type { TemplateBridgePoolStats } from './lib/services/template-bridge-pool';
export { ZEN_GRID_CONFIG, provideZenGrid } from './lib/services/zen-grid-config.token';

// Angular Plugins
export { AngularPluginWrapper, createAngularPlugin } from './lib/plugins/angular-plugin-wrapper';

// Utils
export { EVENT_MAP, HIGH_FREQUENCY_EVENTS } from './lib/utils/event-map';
export { bridgeStoreSignal } from './lib/utils/signal-bridge';
export type { SignalBridgeOptions } from './lib/utils/signal-bridge';
export { isBrowser } from './lib/utils/ssr-guard';

// Core Entry Point
export { Zengrid } from '@zengrid/core';

// Angular-specific Types
export type {
  ZenCellTemplateContext,
  ZenEditorTemplateContext,
  ZenHeaderTemplateContext,
  ZenGridConfig,
  RendererInput,
  EditorInput,
  HeaderRendererInput,
} from './lib/types';

// ─── Re-export Core Types ───────────────────────────────────────────────────

export type {
  CellRef,
  CellRange,
  CellPosition,
  ColumnDef,
  ValueGetterParams,
  GridOptions,
  GridState,
  GridStateSnapshot,
  ColumnStateSnapshot,
  GridExportOptions,
  GridEvents,
  SortState,
  SortDescriptor,
  FilterModel,
  FilterAst,
  FilterAstNode,
  FilterAstTarget,
  FilterValueType,
  QueryState,
  QueryPaginationState,
  DataLoadRequest,
  DataLoadResponse,
  RenderParams,
  EditorParams,
  HeaderRenderParams,
  GridPlugin,
  GridStore,
  GridApiInterface,
  GridPluginSetupContext,
  GridOptionsChange,
  GridOptionsListener,
  CellRenderer,
  CellEditor,
  HeaderRenderer,
  ValidationResult,
  GridEngineSignals,
} from './lib/types';

export type { GridExtension } from '@zengrid/core';
export * from './lib/core-rendering';
export * from './lib/core-features';
