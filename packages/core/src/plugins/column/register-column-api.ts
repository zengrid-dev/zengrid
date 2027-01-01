import type { GridStore, GridApi } from '../../reactive/types';
import type { ColumnStateSnapshot, GridStateSnapshot, SortState, FilterModel } from '../../types';
import type { ColumnModel } from '../../features/columns/column-model';
import type { ColumnConstraints } from '../../features/column-resize';
import { applyColumnState, getColumnState } from './grid-state';

type ApplyOptions = Parameters<typeof applyColumnState>[2];

export function registerColumnApi(
  store: GridStore,
  api: GridApi,
  getModel: () => ColumnModel | null,
  isDragging: () => boolean
): void {
  store.action(
    'column:applyState',
    (state: ColumnStateSnapshot[], apply?: ApplyOptions) =>
      applyColumnState(getModel(), state, apply),
    'column'
  );

  api.register('column', {
    setup: () => store.exec('column:setup'),
    getModel,
    initResize: () => store.exec('column:initResize'),
    attachResize: (el: HTMLElement) => store.exec('column:attachResize', el),
    detachResize: () => store.exec('column:detachResize'),
    resizeColumn: (col: number, width: number) => store.exec('column:resizeColumn', col, width),
    autoFit: (col: number) => store.exec('column:autoFit', col),
    autoFitAll: () => store.exec('column:autoFitAll'),
    setConstraints: (col: number, constraints: ColumnConstraints) =>
      store.exec('column:setConstraints', col, constraints),
    updateResizeHandles: () => store.exec('column:updateResizeHandles'),
    initDrag: () => store.exec('column:initDrag'),
    attachDrag: (el: HTMLElement) => store.exec('column:attachDrag', el),
    detachDrag: () => store.exec('column:detachDrag'),
    isDragging,
    getState: () => getColumnState(getModel()),
    applyState: (state: ColumnStateSnapshot[], apply?: ApplyOptions) =>
      store.exec('column:applyState', state, apply),
    getStateSnapshot: (getSortState: () => SortState[], getFilterState: () => FilterModel[]) => ({
      columns: getColumnState(getModel()),
      sortState: getSortState(),
      filterState: getFilterState(),
    }),
    applyStateSnapshot: (
      snapshot: GridStateSnapshot,
      setSortState: (s: SortState[]) => void,
      setFilterState: (m: FilterModel[]) => void
    ) => {
      if (snapshot.columns?.length) store.exec('column:applyState', snapshot.columns);
      if (snapshot.sortState) setSortState(snapshot.sortState);
      if (snapshot.filterState) setFilterState(snapshot.filterState);
    },
  });
}
