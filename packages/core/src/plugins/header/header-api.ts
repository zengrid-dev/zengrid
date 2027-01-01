import type { GridStore, GridApi } from '../../reactive/types';
import type { HeaderRenderer } from '../../rendering/headers/header-renderer.interface';
export function registerHeaderApi(
  store: GridStore,
  api: GridApi,
  getHeaderHeight: () => number,
  getHeaderCellsContainer: () => HTMLElement | null
) {
  api.register('header', {
    initialize: () => store.exec('header:initialize'),
    render: () => store.exec('header:render'),
    update: (columnIndex: number) => store.exec('header:update', columnIndex),
    updateAll: () => store.exec('header:updateAll'),
    refresh: () => store.exec('header:refresh'),
    registerRenderer: (name: string, renderer: HeaderRenderer) =>
      store.exec('header:registerRenderer', name, renderer),
    syncScroll: (scrollLeft: number) => store.exec('header:syncScroll', scrollLeft),
    getHeaderHeight,
    getHeaderCellsContainer,
    getHeaderContainer: () => store.get('dom.headerContainer'),
  });
}
