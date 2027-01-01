import type { RenderingRuntime } from './runtime';
import { ColumnModelWidthProvider } from '../../rendering/width-provider/column-model-width-provider';

export function registerActions(
  rt: RenderingRuntime,
  computePinLayout: () => void,
  renderPinned: () => void,
  syncView: () => boolean
) {
  const {
    store,
    cache,
    registry,
    opts: { getColumnModel, state, options },
  } = rt;
  store.action(
    'rendering:updateScroller',
    () => {
      const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
      const canvas = store.get('dom.canvas') as HTMLElement | null;
      if (!rt.scroller || !scrollContainer || !canvas) return;

      // A hidden container has no layout yet. Keep the last measured dimensions.
      const viewportWidth = scrollContainer.clientWidth || rt.scroller.viewportWidth;
      const viewportHeight = scrollContainer.clientHeight || rt.scroller.viewportHeight;

      const columnModel = getColumnModel();
      const visibleColCount = columnModel ? columnModel.getVisibleCount() : options.colCount;

      // Update scroller in-place to preserve CellPositioner's lastRange and renderedCells
      if (viewportWidth > 0 && viewportHeight > 0) {
        rt.scroller.setViewport(viewportWidth, viewportHeight);
      }
      rt.scroller.setColCount(visibleColCount);

      if (columnModel) {
        rt.scroller.setWidthProvider(new ColumnModelWidthProvider(columnModel));
      }

      canvas.style.width = `${rt.scroller.getTotalWidth()}px`;
      canvas.style.height = `${rt.scroller.getScrollHeight()}px`;

      // Re-render visible cells so positioner picks up new widths and data mapping
      // renderVisibleCells updates the visible range, then refresh() re-renders all
      // visible cells with correct lastRenderer tracking for proper destroy() cycles
      if (rt.positioner) {
        rt.positioner.renderVisibleCells(state.scrollPosition.top, state.scrollPosition.left);
        rt.positioner.refresh();
      }
      // Column widths/count may have changed — resize and redraw the bands.
      computePinLayout();
      renderPinned();
    },
    'rendering',
    { invalidates: ['rendering:refresh'] }
  );

  store.action(
    'rendering:renderCells',
    (scrollTop: number, scrollLeft: number) => {
      if (rt.positioner) {
        rt.positioner.renderVisibleCells(scrollTop, scrollLeft);
      }
      renderPinned();
    },
    'rendering'
  );

  store.action(
    'rendering:updateCells',
    (cells: Array<{ row: number; col: number }>) => {
      if (rt.positioner) {
        rt.positioner.updateCells(cells);
      }
    },
    'rendering'
  );

  store.action(
    'rendering:refresh',
    () => {
      if (syncView()) return;
      if (rt.positioner) rt.positioner.refresh();
      renderPinned();
    },
    'rendering'
  );

  store.action(
    'rendering:refreshSelectionClasses',
    () => {
      if (rt.positioner) rt.positioner.refreshSelectionClasses();
    },
    'rendering'
  );

  store.action(
    'rendering:clearCache',
    () => {
      if (cache) cache.clear();
    },
    'rendering'
  );

  store.action(
    'rendering:updateCanvasSize',
    () => {
      const canvas = store.get('dom.canvas') as HTMLElement | null;
      if (canvas && rt.scroller) {
        canvas.style.width = `${rt.scroller.getTotalWidth()}px`;
        canvas.style.height = `${rt.scroller.getScrollHeight()}px`;
      }
    },
    'rendering'
  );

  store.action(
    'rendering:setRowCount',
    (count: number) => {
      if (rt.scroller) rt.scroller.setRowCount(count);
    },
    'rendering'
  );

  store.action(
    'rendering:setColCount',
    (count: number) => {
      if (rt.scroller) rt.scroller.setColCount(count);
    },
    'rendering'
  );

  store.action(
    'rendering:registerRenderer',
    (name: string, renderer: any) => {
      registry.register(name, renderer);
    },
    'rendering'
  );
}
