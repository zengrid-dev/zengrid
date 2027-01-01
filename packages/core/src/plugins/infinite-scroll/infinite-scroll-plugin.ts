import { shiftRowStoreAfterPrune } from './prune';
import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { ViewportEvent } from '../../features/viewport/types';
import type { InfiniteScrollPluginOptions } from './types';
export type { InfiniteScrollPluginOptions, InfiniteScrollDOM } from './types';
export function createInfiniteScrollPlugin(options: InfiniteScrollPluginOptions): GridPlugin {
  return {
    name: 'infinite-scroll',
    phase: 130,
    dependencies: ['core'],
    setup(store, api, context): PluginDisposable {
      let isLoadingMoreRows = false;
      let hasMoreRows = true;
      let virtualRowOffset = 0;
      let actualRowCount = 0;
      let disposed = false;
      let generation = 0;
      function invalidate() {
        generation++;
        hasMoreRows = true;
        isLoadingMoreRows = false;
        store.set('infiniteScroll.loading', false);
      }
      let viewportSubscription: (() => void) | null = null;

      store.extend('infiniteScroll.loading', false, 'infinite-scroll');
      store.extend(
        'infiniteScroll.stats',
        {
          virtualOffset: 0,
          rowsInMemory: 0,
          totalRowsLoaded: 0,
          prunedRows: 0,
        },
        'infinite-scroll'
      );

      function updateStats(): void {
        const state = options.getState();
        store.set('infiniteScroll.stats', {
          virtualOffset: virtualRowOffset,
          rowsInMemory: state.data.length,
          totalRowsLoaded: actualRowCount,
          prunedRows: virtualRowOffset,
        });
      }

      async function loadMoreRows(): Promise<void> {
        if (!options.onLoadMoreRows || isLoadingMoreRows) return;

        const request = generation;
        isLoadingMoreRows = true;
        store.set('infiniteScroll.loading', true);

        try {
          const state = options.getState();
          const currentRowCount = state.rowCount;
          const newRows = await options.onLoadMoreRows(currentRowCount);

          if (disposed || generation !== request) return;

          if (!newRows || newRows.length === 0) {
            hasMoreRows = false;
            return;
          }

          const currentData = state.data;
          // In-place append avoids O(n²) cumulative array cloning across batches.
          for (let i = 0; i < newRows.length; i++) {
            currentData.push(newRows[i]);
          }
          actualRowCount += newRows.length;

          const scroller = options.getScroller();

          // Sliding Window: Prune old rows if enabled
          if (options.enableSlidingWindow) {
            const windowSize = options.windowSize ?? 1000;
            const pruneThreshold = options.pruneThreshold ?? windowSize + 200;

            if (currentData.length > pruneThreshold) {
              const rowsToRemove = currentData.length - windowSize;
              const prunedHeight =
                scroller && rowsToRemove <= scroller.rowCount
                  ? scroller.getRowOffset(rowsToRemove)
                  : 0;
              currentData.splice(0, rowsToRemove);
              virtualRowOffset += rowsToRemove;

              shiftRowStoreAfterPrune(store, rowsToRemove, prunedHeight);

              if (options.onDataPruned) {
                options.onDataPruned(rowsToRemove, virtualRowOffset);
              }
            }
          }

          options.setRowCount(currentData.length);
          options.setData(currentData);

          if (scroller) {
            scroller.setRowCount(currentData.length);
            const dom = options.getDOM();
            if (dom) {
              const domHeight =
                typeof scroller.getScrollHeight === 'function'
                  ? scroller.getScrollHeight()
                  : scroller.getTotalHeight();
              dom.updateCanvasSize(scroller.getTotalWidth(), domHeight);
            }
          }

          options.refresh();
          updateStats();
        } catch (error) {
          if (disposed || generation !== request) return;
          console.error('Error loading more rows:', error);
          hasMoreRows = false;
        } finally {
          if (!disposed && request === generation) {
            isLoadingMoreRows = false;
            store.set('infiniteScroll.loading', false);
          }
        }
      }

      store.action(
        'infiniteScroll:init',
        (dataLength: number) => {
          invalidate();
          virtualRowOffset = 0;
          actualRowCount = dataLength;
          updateStats();
        },
        'infinite-scroll'
      );

      store.action(
        'infiniteScroll:setup',
        () => {
          if (!options.enabled || !options.onLoadMoreRows) return;

          const threshold = options.threshold ?? 20;
          const viewportModel = options.getViewportModel();

          viewportSubscription = viewportModel.subscribe({
            onChange: (event: ViewportEvent) => {
              if (event.type !== 'rows' && event.type !== 'range') return;

              const { newRange } = event;
              const state = options.getState();
              const isNearBottom = newRange.endRow >= state.rowCount - threshold;

              if (isNearBottom && !isLoadingMoreRows && hasMoreRows) {
                loadMoreRows();
              }
            },
          });
        },
        'infinite-scroll'
      );

      store.action(
        'infiniteScroll:reset',
        () => {
          invalidate();
          virtualRowOffset = 0;
          actualRowCount = 0;
          updateStats();
        },
        'infinite-scroll'
      );

      api.register('infiniteScroll', {
        getStats: () => store.get('infiniteScroll.stats'),
        isLoading: () => store.get('infiniteScroll.loading'),
        reset: () => store.exec('infiniteScroll:reset'),
      });

      return {
        teardown: [
          context.subscribeOptions(({ changedKeys }) => {
            if (changedKeys.includes('onLoadMoreRows')) invalidate();
          }),
          () => {
            disposed = true;
            if (viewportSubscription) {
              viewportSubscription();
              viewportSubscription = null;
            }
          },
        ],
      };
    },
  };
}
