import type { GridStore } from '../../reactive/types';
import type { RenderingPluginOptions } from './rendering-plugin';
import { VirtualScroller } from '../../rendering/virtual-scroller/virtual-scroller';
import { CellPool } from '../../rendering/cell-pool/cell-pool';
import { CellPositioner } from '../../rendering/cell-positioner/cell-positioner';
import { PinnedRowsRenderer } from '../../rendering/row-pin/pinned-rows-renderer';
import { RendererRegistry } from '../../rendering/renderers/renderer-registry';
import { RendererCache } from '../../rendering/cache';
import { NumberRenderer } from '../../rendering/renderers/number';
import { ImageRenderer } from '../../rendering/renderers/image';
import { AdvancedCellRenderer } from '../../rendering/renderers/advanced-cell';
import { CheckboxRenderer } from '../../rendering/renderers/checkbox';
import { ProgressBarRenderer } from '../../rendering/renderers/progress-bar';
import { LinkRenderer } from '../../rendering/renderers/link';
import { ButtonRenderer } from '../../rendering/renderers/button';
import { DateRenderer } from '../../rendering/renderers/datetime';
import { SelectRenderer } from '../../rendering/renderers/select';
import { ChipRenderer } from '../../rendering/renderers/chip';
import { DropdownRenderer } from '../../rendering/renderers/dropdown';
import { LoadingIndicator } from '../../features/loading';
import { RowHeightManager } from '../../features/row-height';

export function createRuntime(store: GridStore, opts: RenderingPluginOptions) {
  const { options } = opts;
  const registry = new RendererRegistry();
  let cache: RendererCache | null = null;
  let loadingIndicator: LoadingIndicator | null = null;
  // Register built-in renderers
  registry.register('number', new NumberRenderer());
  registry.register('image', new ImageRenderer());
  registry.register('advanced', new AdvancedCellRenderer({ elements: [] }));
  registry.register('checkbox', new CheckboxRenderer());
  registry.register('progress', new ProgressBarRenderer());
  registry.register('link', new LinkRenderer());
  registry.register('button', new ButtonRenderer());
  registry.register('date', new DateRenderer());
  registry.register('select', new SelectRenderer({ options: [{ value: '', label: '' }] }));
  registry.register('chip', new ChipRenderer());
  registry.register('dropdown', new DropdownRenderer({ options: [{ value: '', label: '' }] }));

  // Initialize cache
  if (options.rendererCache?.enabled !== false) {
    cache = new RendererCache(options.rendererCache);
  }

  // Initialize loading indicator
  if (options.loading?.enabled !== false) {
    loadingIndicator = new LoadingIndicator(options.loading);
  }

  return {
    opts,
    store,
    registry,
    cache,
    loadingIndicator,
    rowHeightManager: null as RowHeightManager | null,
    scroller: null as VirtualScroller | null,
    pool: null as CellPool | null,
    positioner: null as CellPositioner | null,
    pinnedRenderer: null as PinnedRowsRenderer | null,
    pinUnsub: null as (() => void) | null,
    rowStyleUnsub: null as (() => void) | null,
    cellStyleUnsub: null as (() => void) | null,
    colPinUnsub: null as (() => void) | null,
    fullWidthUnsub: null as (() => void) | null,
    rafId: null as number | null,
  };
}
export type RenderingRuntime = ReturnType<typeof createRuntime>;

export function releaseViewport(rt: RenderingRuntime) {
  if (rt.rafId !== null) cancelAnimationFrame(rt.rafId);
  if (rt.pinUnsub) rt.pinUnsub();
  if (rt.rowStyleUnsub) rt.rowStyleUnsub();
  if (rt.cellStyleUnsub) rt.cellStyleUnsub();
  if (rt.colPinUnsub) rt.colPinUnsub();
  if (rt.fullWidthUnsub) rt.fullWidthUnsub();
  if (rt.pinnedRenderer) rt.pinnedRenderer.destroy();
  if (rt.positioner) rt.positioner.destroy();
  if (rt.pool) rt.pool.clear();

  rt.scroller = rt.pool = rt.positioner = rt.pinnedRenderer = rt.rowHeightManager = null;
  rt.pinUnsub = rt.rowStyleUnsub = rt.cellStyleUnsub = rt.colPinUnsub = rt.fullWidthUnsub = null;
  rt.rafId = null;
  rt.cache?.clear();
}
