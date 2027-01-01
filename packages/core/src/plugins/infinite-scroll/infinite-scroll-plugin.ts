import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { ViewportModel } from '../../features/viewport/viewport-model';
import type { ViewportEvent } from '../../features/viewport/types';
import type { VirtualScroller } from '../../rendering/virtual-scroller';
export interface InfiniteScrollDOM {
  updateCanvasSize(width: number, height: number): void;
}

export interface InfiniteScrollPluginOptions {
  enabled: boolean;
  threshold?: number;
  enableSlidingWindow?: boolean;
  windowSize?: number;
  pruneThreshold?: number;
  onLoadMoreRows: (currentRowCount: number) => Promise<any[][]>;
  onDataPruned?: (rowsRemoved: number, virtualOffset: number) => void;
  getViewportModel: () => ViewportModel;
  getScroller: () => VirtualScroller | null;
  getDOM: () => InfiniteScrollDOM | null;
  setData: (data: any[][]) => void;
  refresh: () => void;
  getState: () => { data: any[][]; rowCount: number };
  setRowCount: (count: number) => void;
}

export function createInfiniteScrollPlugin(options: InfiniteScrollPluginOptions): GridPlugin {
  return {
    name: 'infinite-scroll',
    phase: 130,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      let isLoadingMoreRows = false;
      let hasMoreRows = true;
      let virtualRowOffset = 0;
      let actualRowCount = 0;
      let disposed = false;
      let viewportSubscription: (() => void) | null = null;

      function shiftRowStoreAfterPrune(rowsRemoved: number, prunedHeight: number): void {
        if (rowsRemoved <= 0) return;

        const currentTop = store.get('scroll.top') as number | undefined;
        if (typeof currentTop === 'number') {
          store.set('scroll.top', Math.max(0, currentTop - prunedHeight));
        }

        const ranges = store.get('selection.ranges') as
          | Array<{
              startRow: number;
              endRow: number;
              startCol: number;
              endCol: number;
            }>
          | undefined;
        if (Array.isArray(ranges)) {
          const shifted = [];
          for (let i = 0; i < ranges.length; i++) {
            const r = ranges[i];
            if (r.endRow < rowsRemoved) continue;
            shifted.push({
              ...r,
              startRow: Math.max(0, r.startRow - rowsRemoved),
              endRow: r.endRow - rowsRemoved,
            });
          }
          store.set('selection.ranges', shifted);
        }

        const active = store.get('selection.active') as { row: number; col: number } | null | undefined;
        if (active) {
          store.set(
            'selection.active',
            active.row < rowsRemoved ? null : { ...active, row: active.row - rowsRemoved }
          );
        }

        const editing = store.get('editing.active') as { row: number; col: number } | null | undefined;
        if (editing) {
          store.set(
            'editing.active',
            editing.row < rowsRemoved ? null : { ...editing, row: editing.row - rowsRemoved }
          );
        }
      }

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

        isLoadingMoreRows = true;
        store.set('infiniteScroll.loading', true);

        try {
          const state = options.getState();
          const currentRowCount = state.rowCount;
          const newRows = await options.onLoadMoreRows(currentRowCount);

          if (disposed) return;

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

              shiftRowStoreAfterPrune(rowsToRemove, prunedHeight);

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
          if (disposed) return;
          console.error('Error loading more rows:', error);
          hasMoreRows = false;
        } finally {
          isLoadingMoreRows = false;
          if (!disposed) {
            store.set('infiniteScroll.loading', false);
          }
        }
      }

      store.action(
        'infiniteScroll:init',
        (dataLength: number) => {
          if (actualRowCount === 0) {
            actualRowCount = dataLength;
            updateStats();
          }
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
          isLoadingMoreRows = false;
          hasMoreRows = true;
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
