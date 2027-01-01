// Rendering - Height and Width Providers
export type { HeightProvider, HeightProviderOptions } from '../rendering/height-provider';
export { UniformHeightProvider, VariableHeightProvider } from '../rendering/height-provider';

export type { WidthProvider, WidthProviderOptions } from '../rendering/width-provider';
export {
  UniformWidthProvider,
  VariableWidthProvider,
  ColumnModelWidthProvider,
} from '../rendering/width-provider';

// Rendering - Virtual Scroller
export type { VirtualScrollerOptions, CellPosition } from '../rendering/virtual-scroller';
export { VirtualScroller } from '../rendering/virtual-scroller';

// Rendering - CellPool
export type { CellPoolOptions, CellPoolStats } from '../rendering/cell-pool';
export { CellPool } from '../rendering/cell-pool';

// Rendering - CellPositioner
export type { CellPositionerOptions } from '../rendering/cell-positioner';
export { CellPositioner } from '../rendering/cell-positioner';

// Rendering - Row spanning (provider hook; enterprise supplies the implementation)
export type {
  RowSpanProvider,
  RowSpanContext,
  ColumnSpanInfo,
} from '../rendering/row-span/row-span';

// Rendering - Row pinning (provider hook; enterprise supplies the implementation)
export type {
  RowPinProvider,
  RowPinContext,
  RowPinLayout,
  RowPinPosition,
  PinnedDataRow,
} from '../rendering/row-pin/row-pin';
export { PinnedRowsRenderer } from '../rendering/row-pin/pinned-rows-renderer';
export type { PinnedRowsRendererOptions } from '../rendering/row-pin/pinned-rows-renderer';

// Rendering - Row styling (provider hook; enterprise supplies the implementation)
export type {
  RowStyleProvider,
  RowStyleContext,
  RowStyleResult,
} from '../rendering/row-style/row-style';

// Rendering - Cell styling (column-level helpers + enterprise provider hook)
export type {
  CellStyleParams,
  CellClassValue,
  CellStyleValue,
  CellStyleProvider,
  CellStyleContext,
  CellStyleResult,
} from '../rendering/cell-style/cell-style';
export { toCellClasses, toCellStyle } from '../rendering/cell-style/cell-style';

// Rendering - Column pinning (provider hook; enterprise supplies the implementation)
export type {
  ColumnPinProvider,
  ColumnPinContext,
  ColumnPinInfo,
  ColumnPinLayout,
  ResolvedColumnPin,
} from '../rendering/col-pin/col-pin';
export { resolveColumnPin } from '../rendering/col-pin/col-pin';

// Rendering - Full-width rows (provider hook; enterprise supplies the implementation)
export type {
  FullWidthRowProvider,
  FullWidthRowContext,
  FullWidthRowResult,
} from '../rendering/full-width/full-width';

// Rendering - Column groups (provider hook; enterprise supplies the implementation)
export type {
  ColumnGroupProvider,
  ColumnGroupContext,
  ColumnGroupInfo,
  ColumnGroupCell,
  ColumnGroupLayout,
  ResolvedGroupCell,
} from '../rendering/col-group/col-group';
export { resolveColumnGroupCells } from '../rendering/col-group/col-group';

// Rendering - Renderers
export type { CellRenderer, RenderParams } from '../rendering/renderers';
export {
  RendererRegistry,
  TextRenderer,
  NumberRenderer,
  ImageRenderer,
  AdvancedCellRenderer,
} from '../rendering/renderers';
export type {
  NumberRendererOptions,
  ImageRendererOptions,
  AdvancedCellRendererOptions,
  CompositeElement,
  ConditionalStyle,
} from '../rendering/renderers';

// Rendering - Headers
export type {
  HeaderRenderer,
  HeaderRenderParams,
} from '../rendering/headers/header-renderer.interface';
export type { ResolvedHeaderConfig } from '../types/header';
export {
  TextHeaderRenderer,
  SortableHeaderRenderer,
  FilterableHeaderRenderer,
  CheckboxHeaderRenderer,
  IconHeaderRenderer,
} from '../rendering/headers/renderers';

// Rendering - Cache
export type { IRendererCache, RendererCacheConfig, CachedRenderContent } from '../rendering/cache';
export { RendererCache } from '../rendering/cache';
