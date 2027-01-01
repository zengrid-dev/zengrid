import type { HTMLAttributes, VNodeChild, VNodeProps } from 'vue';
import type {
  gridAdapter,
  CellRange,
  FilterModel,
  SortState,
  RenderParams,
  HeaderRenderParams,
  EditorParams,
  Zengrid,
} from '@zengrid/core';

export interface GridModels {
  sortState: SortState[];
  filterState: FilterModel[];
  selection: CellRange[];
  currentPage: number;
  data: unknown[][];
}

export type ZenGridEventProps = gridAdapter.ZenGridEventProps;
export type ZenGridProps = gridAdapter.ZenGridProps & {
  [K in keyof GridModels as `onUpdate:${K}`]?: (value: GridModels[K]) => void;
};
export interface VueEditorParams extends EditorParams {
  sourceRow: number;
  value: unknown;
  onChange(value: unknown): void;
}
export interface ZenGridSlots {
  default?: () => VNodeChild;
  overlay?: () => VNodeChild;
  [key: `cell-${string}`]: (params: RenderParams & { sourceRow: number }) => VNodeChild;
  [key: `header-${string}`]: (params: HeaderRenderParams) => VNodeChild;
  [key: `editor-${string}`]: (params: VueEditorParams) => VNodeChild;
}
export interface ZenGridInstance {
  readonly grid: Zengrid | null;
  $props: ZenGridProps & VNodeProps & Omit<HTMLAttributes, keyof ZenGridProps>;
  $slots: ZenGridSlots;
}
