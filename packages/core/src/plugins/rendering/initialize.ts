import type { RenderingRuntime } from './runtime';
import { releaseViewport } from './runtime';
import type { createRenderCallbacks } from './callbacks';
import { VirtualScroller } from '../../rendering/virtual-scroller/virtual-scroller';
import { CellPool } from '../../rendering/cell-pool/cell-pool';
import { CellPositioner } from '../../rendering/cell-positioner/cell-positioner';
import { PinnedRowsRenderer } from '../../rendering/row-pin/pinned-rows-renderer';
import { RowHeightManager } from '../../features/row-height';
import { SegmentTreeHeightProvider } from '../../rendering/height-provider/segment-tree-height-provider';
import { ColumnModelWidthProvider } from '../../rendering/width-provider/column-model-width-provider';

export function bindInitialization(
  rt: RenderingRuntime,
  createPositionerCallbacks: ReturnType<typeof createRenderCallbacks>['createPositionerCallbacks'],
  computePinLayout: () => void,
  renderPinned: () => void
) {
  const {
    store,
    opts: { getColumnModel, options },
    registry,
    cache,
  } = rt;
  store.action(
    'rendering:initialize',
    (preReadWidth?: number, preReadHeight?: number) => {
      const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
      const canvas = store.get('dom.canvas') as HTMLElement | null;
      if (!scrollContainer || !canvas) return;

      // Use pre-read dimensions to avoid forced reflow after DOM setup
      const viewportWidth = preReadWidth ?? scrollContainer.clientWidth;
      const viewportHeight = preReadHeight ?? scrollContainer.clientHeight;

      // Initialize row height system
      const rowHeightMode = options.rowHeightMode ?? 'fixed';
      let heightProvider;

      if (rowHeightMode !== 'fixed') {
        const defaultHeight = Array.isArray(options.rowHeight)
          ? options.rowHeight[0]
          : options.rowHeight;

        heightProvider = new SegmentTreeHeightProvider(options.rowCount, defaultHeight);

        rt.rowHeightManager = new RowHeightManager({
          mode: rowHeightMode,
          config: {
            defaultHeight,
            minHeight: options.rowHeightConfig?.minHeight,
            maxHeight: options.rowHeightConfig?.maxHeight,
            heightAffectingColumns: options.rowHeightConfig?.heightAffectingColumns,
            measureTiming: options.rowHeightConfig?.measureTiming,
            measureBatchSize: options.rowHeightConfig?.measureBatchSize,
            debounceMs: options.rowHeightConfig?.debounceMs,
            cacheHeights: options.rowHeightConfig?.cacheHeights,
          },
          heightProvider,
          columns: options.columns ?? [],
          onHeightUpdate: () => {
            if (canvas && rt.scroller) {
              canvas.style.height = `${rt.scroller.getScrollHeight()}px`;
            }
          },
        });
      }

      const columnModel = getColumnModel();
      const widthProvider = columnModel ? new ColumnModelWidthProvider(columnModel) : undefined;
      const visibleColCount = columnModel ? columnModel.getVisibleCount() : options.colCount;

      // Initialize VirtualScroller
      rt.scroller = new VirtualScroller({
        rowCount: options.rowCount,
        colCount: visibleColCount,
        rowHeight: options.rowHeight,
        colWidth: options.colWidth,
        widthProvider,
        viewportWidth,
        viewportHeight,
        heightProvider,
        overscanRows: options.overscanRows ?? 10,
        overscanCols: options.overscanCols ?? 5,
      });

      // Update canvas size
      canvas.style.width = `${rt.scroller.getTotalWidth()}px`;
      canvas.style.height = `${rt.scroller.getScrollHeight()}px`;

      // Initialize CellPool
      const cellsContainer = canvas.querySelector('.zg-cells') as HTMLElement;
      const pinLeftBand = canvas.querySelector('.zg-pin-left') as HTMLElement | null;
      const pinRightBand = canvas.querySelector('.zg-pin-right') as HTMLElement | null;
      rt.pool = new CellPool({
        container: cellsContainer,
        initialSize: options.enableCellPooling === false ? 0 : 100,
        maxSize: options.enableCellPooling === false ? 0 : 500,
      });

      // Initialize CellPositioner
      const callbacks = createPositionerCallbacks();
      rt.positioner = new CellPositioner({
        scroller: rt.scroller,
        pool: rt.pool,
        registry,
        cache: cache ?? undefined,
        rowHeightManager: rt.rowHeightManager ?? undefined,
        spanProvider: options.spanProvider,
        rowStyleProvider: options.rowStyleProvider,
        cellStyleProvider: options.cellStyleProvider,
        colPinProvider: options.colPinProvider,
        fullWidthProvider: options.fullWidthProvider,
        cellsContainer,
        pinLeftBand: pinLeftBand ?? undefined,
        pinRightBand: pinRightBand ?? undefined,
        getPinColumns: options.colPinProvider
          ? () => {
              const cm = getColumnModel();
              if (!cm) return [];
              return cm.getVisibleColumnsInOrder().map((c: any, i: number) => ({
                index: i,
                width: c.actualWidth,
                def: c.definition,
              }));
            }
          : undefined,
        ...callbacks,
      });

      // Re-render when row styling depends on mutable state and changes.
      rt.rowStyleUnsub =
        options.rowStyleProvider?.subscribe?.(() => rt.positioner?.refresh()) ?? null;

      // Re-render when grid-wide cell styling depends on mutable state and changes.
      rt.cellStyleUnsub =
        options.cellStyleProvider?.subscribe?.(() => rt.positioner?.refresh()) ?? null;

      // Re-render the body when the pinned set changes live (the header plugin
      // subscribes separately to re-sync its frozen cells).
      rt.colPinUnsub = options.colPinProvider?.subscribe?.(() => rt.positioner?.refresh()) ?? null;

      // Re-render when which rows are full-width depends on mutable state.
      rt.fullWidthUnsub =
        options.fullWidthProvider?.subscribe?.(() => rt.positioner?.refresh()) ?? null;

      // Pinned-row bands (off unless a provider is configured).
      if (options.pinProvider) {
        const pinnedTop = store.get('dom.pinnedTop') as HTMLElement | null;
        const pinnedBottom = store.get('dom.pinnedBottom') as HTMLElement | null;
        if (pinnedTop && pinnedBottom) {
          rt.pinnedRenderer = new PinnedRowsRenderer({
            topBand: pinnedTop,
            bottomBand: pinnedBottom,
            scroller: rt.scroller,
            registry,
            getData: callbacks.getData,
            getColumn: callbacks.getColumn,
          });
          computePinLayout();
          renderPinned();
          // Re-render the bands whenever the pinned set changes (e.g. a user pins a row).
          rt.pinUnsub =
            options.pinProvider.subscribe?.(() => {
              computePinLayout();
              renderPinned();
            }) ?? null;
        }
      }

      store.set('rendering.initialized', true);
    },
    'rendering'
  );

  store.action(
    'rendering:reconfigure',
    () => {
      if (!rt.scroller) return;
      releaseViewport(rt);
      store.exec('rendering:initialize');
      store.exec('rendering:syncAfterPipeline');
    },
    'rendering'
  );
}
