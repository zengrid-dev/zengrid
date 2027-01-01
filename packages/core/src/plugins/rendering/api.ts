import type { RenderingRuntime } from './runtime';
import type { GridApi } from '../../reactive/types';
export function registerApi(rt: RenderingRuntime, api: GridApi) {
  const {
    store,
    registry,
    cache,
    opts: { options, state },
  } = rt;
  api.register('rendering', {
    initialize: () => store.exec('rendering:initialize'),
    updateScroller: () => store.exec('rendering:updateScroller'),
    renderCells: (top: number, left: number) => store.exec('rendering:renderCells', top, left),
    updateCells: (cells: Array<{ row: number; col: number }>) =>
      store.exec('rendering:updateCells', cells),
    refresh: () => store.exec('rendering:refresh'),
    refreshSelectionClasses: () => store.exec('rendering:refreshSelectionClasses'),
    clearCache: () => store.exec('rendering:clearCache'),
    handleScroll: (top: number, left: number) => store.exec('rendering:handleScroll', top, left),
    updateCanvasSize: () => store.exec('rendering:updateCanvasSize'),
    syncAfterPipeline: () => store.exec('rendering:syncAfterPipeline'),
    setRowCount: (count: number) => store.exec('rendering:setRowCount', count),
    setColCount: (count: number) => store.exec('rendering:setColCount', count),
    registerRenderer: (name: string, renderer: any) =>
      store.exec('rendering:registerRenderer', name, renderer),
    getScroller: () => rt.scroller,
    getPositioner: () => rt.positioner,
    getPool: () => rt.pool,
    getRegistry: () => registry,
    getCache: () => cache,
    getRowHeightManager: () => rt.rowHeightManager,
    isInitialized: () => store.get('rendering.initialized'),
    getStats: () => {
      const visibleRange = rt.scroller
        ? rt.scroller.calculateVisibleRange(state.scrollPosition.top, state.scrollPosition.left)
        : null;
      const visibleCells = visibleRange
        ? (visibleRange.endRow - visibleRange.startRow) *
          (visibleRange.endCol - visibleRange.startCol)
        : 0;
      return {
        rowCount: options.rowCount,
        colCount: options.colCount,
        visibleCells,
        poolStats: rt.pool?.stats ?? { active: 0, pooled: 0, total: 0 },
        cacheStats: cache?.getStats(),
      };
    },
    getDimensions: () =>
      rt.scroller
        ? { width: rt.scroller.getTotalWidth(), height: rt.scroller.getTotalHeight() }
        : { width: 0, height: 0 },
    getColumnPosition: (col: number) => {
      if (!rt.scroller) return { x: 0, width: 0 };
      const position = rt.scroller.getCellPosition(0, col);
      return { x: position.x, width: position.width };
    },
    getCellPosition: (row: number, col: number) =>
      rt.scroller ? rt.scroller.getCellPosition(row, col) : { x: 0, y: 0, width: 0, height: 0 },
    getScrollOffsetForCell: (row: number, col: number) => {
      if (!rt.scroller) return { x: 0, y: 0 };
      const position = rt.scroller.getCellPosition(row, col);
      return {
        x: position.x,
        y: rt.scroller.virtualOffsetToScrollOffset(position.y),
      };
    },
    getVisibleRange: () =>
      rt.scroller
        ? rt.scroller.calculateVisibleRange(state.scrollPosition.top, state.scrollPosition.left)
        : null,
    subscribeToViewport: (viewportModel: any) => {
      if (rt.positioner) rt.positioner.subscribeToViewport(viewportModel);
    },
    setReactiveModels: (scrollModel: any, viewportModel: any) => {
      if (rt.scroller) rt.scroller.setReactiveModels(scrollModel, viewportModel);
    },
    getScrollPosition: () => ({ ...state.scrollPosition }),
  });
}
