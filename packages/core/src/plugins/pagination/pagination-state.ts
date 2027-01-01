import type { GridStore } from '../../reactive/types';
import type { GridOptions } from '../../types';
import { resolveQueryExecutionMode } from '../../grid/query-mode';

export function createPaginationState(store: GridStore, options: GridOptions) {
  store.extend('pagination.currentPage', 0, 'pagination', 80);
  store.extend('pagination.pageSize', options.pagination?.pageSize ?? 100, 'pagination', 80);
  store.extend('pagination.totalPages', 0, 'pagination', 80);

  // Frontend pagination: slice the post-sort/filter view down to the
  // current page so virtual scrolling only renders that page. Backend
  // pagination is sliced by the data plugin, so no pipeline phase there.
  const isFrontend = resolveQueryExecutionMode(options.dataMode) !== 'backend';
  if (isFrontend) {
    store.computed(
      'pipeline.pagination',
      () => {
        const upstream = upstreamRows();
        if (!upstream) return undefined;
        const pageSize = store.getUnphased('pagination.pageSize') as number;
        if (!Number.isFinite(pageSize) || pageSize <= 0) return upstream;
        const currentPage = store.getUnphased('pagination.currentPage') as number;
        const start = Math.max(0, currentPage) * pageSize;
        return upstream.slice(start, start + pageSize);
      },
      'pagination',
      30
    );
  }

  function upstreamRows() {
    return (
      (store.getUnphased('pipeline.filter') as number[] | undefined) ??
      (store.getUnphased('pipeline.sort') as number[] | undefined) ??
      (store.getUnphased('rows.indices') as number[] | undefined)
    );
  }

  function getEffectiveRowCount(): number {
    const rows = isFrontend ? upstreamRows() : undefined;
    return rows?.length ?? (store.get('rows.count') as number) ?? options.rowCount;
  }

  function getTotalPages(): number {
    const pageSize = store.get('pagination.pageSize') as number;
    if (pageSize <= 0) return 0;
    const rowCount = getEffectiveRowCount();
    if (rowCount <= 0) return 0;
    return Math.ceil(rowCount / pageSize);
  }

  function validateAndClamp(): void {
    const totalPages = getTotalPages();
    const currentPage = store.get('pagination.currentPage') as number;
    if (totalPages === 0) {
      store.set('pagination.currentPage', 0);
    } else if (currentPage >= totalPages) {
      store.set('pagination.currentPage', Math.max(0, totalPages - 1));
    }
    store.set('pagination.totalPages', totalPages);
  }

  return { getEffectiveRowCount, getTotalPages, validateAndClamp };
}
