import { createFilterUIPlugin } from '../plugins/filter-ui';
import { createInfiniteScrollPlugin } from '../plugins/infinite-scroll';
import { ViewportModel } from '../features/viewport/viewport-model';
import type { SlimGridContext } from './grid-context';

export interface OptionalPluginsAccessors {
  getColumnModel: () => any;
  getDataAccessor: () => any;
  setDataAccessor: (da: any) => void;
}

/**
 * Install optional plugins (FilterUI, InfiniteScroll) once core plugins and
 * late-binding closures have been registered on the grid context.
 */
export function installOptionalPlugins(
  ctx: SlimGridContext,
  accessors: OptionalPluginsAccessors
): void {
  const { options, pluginHost, store } = ctx;

  installFilterUI(ctx, accessors);

  if (options.infiniteScrolling?.enabled && options.onLoadMoreRows) {
    const cfg = options.infiniteScrolling;
    const infiniteScrollViewport = new ViewportModel();

    const unsubScroll = ctx.events.on('scroll', (payload: any) => {
      if (payload.visibleRange) {
        infiniteScrollViewport.setRange(payload.visibleRange, {
          top: payload.scrollTop,
          left: payload.scrollLeft,
        });
      }
    });
    ctx._cleanup?.push(unsubScroll);

    pluginHost.use(
      createInfiniteScrollPlugin({
        enabled: true,
        threshold: cfg.threshold,
        enableSlidingWindow: cfg.enableSlidingWindow,
        windowSize: cfg.windowSize,
        pruneThreshold: cfg.pruneThreshold,
        onLoadMoreRows: (count) => options.onLoadMoreRows?.(count) ?? Promise.resolve([]),
        onDataPruned: cfg.onDataPruned,
        getViewportModel: () => infiniteScrollViewport,
        getScroller: () => {
          const renderingApi = ctx.gridApi.getMethod('rendering', 'getScroller');
          return renderingApi ? renderingApi() : null;
        },
        getDOM: () => {
          const domApi = ctx.gridApi.getMethod('dom', 'getCanvas');
          return domApi
            ? {
                canvas: domApi(),
                updateCanvasSize: (w: number, h: number) =>
                  store.exec('dom:updateCanvasSize', w, h),
              }
            : null;
        },
        setData: (data: any[][]) => {
          ctx.state.data = data;
          const nextAccessor = ctx.engineBridge
            ? ctx.engineBridge.setArrayData(data, 'infiniteScroll')
            : accessors.getDataAccessor();
          if (nextAccessor) accessors.setDataAccessor(nextAccessor);
          store.exec('core:setData', data);
        },
        refresh: () => {
          store.exec('rendering:refresh');
        },
        getState: () => ({
          data: ctx.state.data,
          rowCount: ctx.optionsManager.getOptions().rowCount,
        }),
        setRowCount: (count: number) => {
          ctx.optionsManager.update({ rowCount: count });
          ctx.engineBridge?.syncRowCount(count);
        },
      })
    );
  }
}

export function installFilterUI(
  ctx: SlimGridContext,
  accessors: Pick<OptionalPluginsAccessors, 'getColumnModel' | 'getDataAccessor'>
): void {
  const { options, pluginHost } = ctx;
  if (
    options.columns &&
    options.columns.length > 0 &&
    pluginHost.has('filter') &&
    !pluginHost.has('filter-ui')
  ) {
    pluginHost.use(
      createFilterUIPlugin({
        getColumns: () => options.columns,
        getColumnDef: (dataCol: number) => options.columns?.[dataCol],
        getColumnModel: accessors.getColumnModel,
        getDataAccessor: accessors.getDataAccessor,
        getContainer: () => ctx.container,
      })
    );
  }
}
