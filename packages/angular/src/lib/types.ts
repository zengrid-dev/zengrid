import type { TemplateRef, Type } from '@angular/core';
import type {
  CellRef,
  CellRange,
  CellPosition,
  ColumnDef,
  ValueGetterParams,
  GridOptions,
  GridEvents,
  GridState,
  GridStateSnapshot,
  ColumnStateSnapshot,
  GridExportOptions,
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
} from '@zengrid/core';

export type {
  CellRef,
  CellRange,
  CellPosition,
  ColumnDef,
  ValueGetterParams,
  GridOptions,
  GridEvents,
  GridState,
  GridStateSnapshot,
  ColumnStateSnapshot,
  GridExportOptions,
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
};

export interface ZenCellTemplateContext {
  $implicit: any;
  value: any;
  cell: CellRef;
  row: any;
  column: ColumnDef;
  isSelected: boolean;
}

export interface ZenEditorTemplateContext {
  $implicit: any;
  value: any;
  cell: CellRef;
  column?: ColumnDef;
  row?: any;
  onComplete: (value: any) => void;
  onCancel: () => void;
  onChange: (value: any) => void;
}

export interface ZenHeaderTemplateContext {
  $implicit: ColumnDef;
  column: ColumnDef;
  sortState: 'asc' | 'desc' | null;
}

export type ZenGridConfig = Partial<GridOptions>;

export type RendererInput = string | CellRenderer | TemplateRef<ZenCellTemplateContext> | Type<any>;
export type EditorInput =
  | string
  | CellEditor
  | (new () => CellEditor)
  | TemplateRef<ZenEditorTemplateContext>
  | Type<any>;
export type HeaderRendererInput =
  | string
  | HeaderRenderer
  | TemplateRef<ZenHeaderTemplateContext>
  | Type<any>;
