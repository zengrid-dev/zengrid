import type { GridPlugin, PluginDisposable, GridStore, GridApi } from '../../reactive/types';
import type { GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { DataAccessor } from '../../data/data-accessor/data-accessor.interface';
import { createRuntime, releaseViewport } from './runtime';
import { bindInitialization } from './initialize';
import { createRenderCallbacks } from './callbacks';
import { registerActions } from './actions';
import { registerApi } from './api';
import { bindScroll } from './scroll';
export interface RenderingPluginOptions {
  options: GridOptions;
  state: GridState;
  events: EventEmitter<GridEvents>;
  getDataAccessor: () => DataAccessor | null;
  getColumnModel: () => any;
  getSelectionChecker: () => ((row: number, col: number) => boolean) | null;
}

/**
 * RenderingPlugin - Manages virtual scrolling, cell rendering, and rendering infrastructure.
 *
 * Replaces the legacy GridInit and GridScroll classes. Owns VirtualScroller,
 * CellPool, CellPositioner, RendererRegistry, RendererCache, RowHeightManager,
 * and LoadingIndicator.
 */
export function createRenderingPlugin(opts: RenderingPluginOptions): GridPlugin {
  return {
    name: 'rendering',
    phase: 30,
    dependencies: ['core', 'dom'],
    setup(store: GridStore, api: GridApi): PluginDisposable {
      const rt = createRuntime(store, opts);
      const { options, events, getDataAccessor, state } = opts;
      const { loadingIndicator, cache } = rt;
      const { computePinLayout, renderPinned, createPositionerCallbacks } =
        createRenderCallbacks(rt);
      store.extend('rendering.initialized', false, 'rendering', 30);
      bindInitialization(rt, createPositionerCallbacks, computePinLayout, renderPinned);
      registerActions(rt, computePinLayout, renderPinned, () => {
        if (store.getUnphased('rows.viewIndices') === lastViewIndicesRef) return false;
        syncViewport();
        return true;
      });
      bindScroll(rt, renderPinned);
      registerApi(rt, api);
      // Single-responsibility viewport sync: resize the virtual scroller +
      // canvas to the current pipeline view, drop stale cache, and re-render.
      // This is the one shared implementation — explicit callers (sort,
      // pagination, init) run it synchronously via the action below; the
      // effect is a reactive safety net for pipeline changes that don't route
      // through an explicit call (e.g. filter, programmatic sort/filter).
      let lastViewIndicesRef: number[] | undefined;
      function syncViewport(): void {
        if (!rt.scroller) return;
        const viewIndices = store.getUnphased('rows.viewIndices') as number[] | undefined;
        lastViewIndicesRef = viewIndices;
        const rawCount = store.getUnphased('rows.count') as number | undefined;
        const sparseCount = !rawCount ? (getDataAccessor()?.rowCount ?? 0) : 0;
        const visibleCount =
          viewIndices && (viewIndices.length > 0 || sparseCount === 0)
            ? viewIndices.length
            : sparseCount > 0
              ? sparseCount
              : options.rowCount;
        rt.scroller.setRowCount(visibleCount);
        const canvas = store.get('dom.canvas') as HTMLElement | null;
        if (canvas) {
          canvas.style.width = `${rt.scroller.getTotalWidth()}px`;
          canvas.style.height = `${rt.scroller.getScrollHeight()}px`;
        }
        if (cache) cache.clear();
        // Re-render against the freshly-clamped visible range with fresh data.
        // refresh() can't be used here: it reuses the previous range (out of
        // bounds when the page shrinks) and skips cells whose row/col key is
        // unchanged even though the underlying data changed (page switch).
        if (rt.positioner) {
          rt.positioner.clearRenderedCells();
          rt.positioner.renderVisibleCells(state.scrollPosition.top, state.scrollPosition.left);
        }
        // The view (sort/filter/page) changed, so which rows are pinned may have too.
        computePinLayout();
        renderPinned();
      }

      store.action('rendering:syncAfterPipeline', syncViewport, 'rendering');

      store.effect(
        'rendering:syncAfterPipeline:auto',
        () => {
          const viewIndices = store.getUnphased('rows.viewIndices') as number[] | undefined;
          // Explicit callers advance lastViewIndicesRef, so this coalesces to a
          // no-op on the next frame and avoids a duplicate render.
          if (viewIndices === lastViewIndicesRef) return;
          syncViewport();
        },
        'rendering',
        30
      );
      // Setup loading listeners (store unsubs for teardown)
      const eventUnsubs: Array<() => void> = [];
      eventUnsubs.push(
        events.on('loading:start', (event) => {
          const container = (store.get('dom.viewport') as HTMLElement | null)?.parentElement;
          if (loadingIndicator && container) {
            loadingIndicator.show(container, { isLoading: true, message: event.message });
          }
        }),
        events.on('loading:end', () => {
          if (loadingIndicator) loadingIndicator.hide();
        }),
        events.on('loading:progress', (event) => {
          if (loadingIndicator) {
            loadingIndicator.update({
              isLoading: true,
              progress: event.progress,
              message: event.message,
            });
          }
        })
      );

      return {
        teardown: [
          () => {
            for (const unsub of eventUnsubs) unsub();
            loadingIndicator?.destroy();
            releaseViewport(rt);
          },
        ],
      };
    },
  };
}
