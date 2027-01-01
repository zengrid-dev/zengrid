import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { GridOptions } from '../../types';
import { Paginator } from '../../features/pagination';
import { createPaginationState } from './pagination-state';
import { createPaginationLayout } from './pagination-layout';

export interface PaginationPluginOptions {
  options: GridOptions;
}

/**
 * PaginationPlugin - Manages pagination state and controls.
 *
 * Replaces the legacy GridPagination class. Wraps the Paginator feature
 * and exposes it through store actions and API methods.
 */
export function createPaginationPlugin(opts: PaginationPluginOptions): GridPlugin {
  return {
    name: 'pagination',
    phase: 80,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      const { options } = opts;

      if (!options.pagination?.enabled) {
        // Register no-op API so callers don't need to check
        api.register('pagination', {
          goToPage: () => {},
          nextPage: () => {},
          previousPage: () => {},
          firstPage: () => {},
          lastPage: () => {},
          setPageSize: () => {},
          getCurrentPage: () => 0,
          getPageSize: () => 100,
          getTotalPages: () => 0,
          update: () => {},
        });
        return { teardown: [] };
      }

      const layout = createPaginationLayout(api, options);
      const paginator = new Paginator(options.pagination);

      const { getEffectiveRowCount, getTotalPages, validateAndClamp } = createPaginationState(
        store,
        options
      );

      function updatePaginationUI(): void {
        validateAndClamp();

        const currentPage = store.get('pagination.currentPage') as number;
        const pageSize = store.get('pagination.pageSize') as number;
        const totalPages = store.get('pagination.totalPages') as number;
        const totalRows = getEffectiveRowCount();

        const state = {
          currentPage,
          totalPages,
          pageSize,
          totalRows,
          pageSizeOptions: options.pagination?.pageSizeOptions ?? [25, 50, 100, 200, 500],
        };

        const handlers = {
          onPageChange: (page: number) => store.exec('pagination:goToPage', page),
          onPageSizeChange: (size: number) => store.exec('pagination:setPageSize', size),
          onFirstPage: () => store.exec('pagination:firstPage'),
          onLastPage: () => store.exec('pagination:lastPage'),
          onNextPage: () => store.exec('pagination:nextPage'),
          onPreviousPage: () => store.exec('pagination:previousPage'),
        };

        layout.render(() => paginator.render(state, handlers));
      }

      store.action(
        'pagination:goToPage',
        (page: number) => {
          const totalPages = getTotalPages();
          if (!Number.isSafeInteger(page) || page < 0 || page >= totalPages) return;
          const currentPage = store.get('pagination.currentPage') as number;
          if (currentPage === page) return;
          store.set('pagination.currentPage', page);
          updatePaginationUI();
          store.exec('rendering:syncAfterPipeline');
          if (options.onPageChange) {
            options.onPageChange(page, store.get('pagination.pageSize') as number);
          }
        },
        'pagination'
      );

      store.action(
        'pagination:nextPage',
        () => {
          const page = store.get('pagination.currentPage') as number;
          store.exec('pagination:goToPage', page + 1);
        },
        'pagination'
      );

      store.action(
        'pagination:previousPage',
        () => {
          const page = store.get('pagination.currentPage') as number;
          store.exec('pagination:goToPage', page - 1);
        },
        'pagination'
      );

      store.action(
        'pagination:firstPage',
        () => {
          store.exec('pagination:goToPage', 0);
        },
        'pagination'
      );

      store.action(
        'pagination:lastPage',
        () => {
          const totalPages = getTotalPages();
          store.exec('pagination:goToPage', totalPages - 1);
        },
        'pagination'
      );

      store.action(
        'pagination:setPageSize',
        (pageSize: number) => {
          if (!Number.isFinite(pageSize) || pageSize <= 0) return;
          pageSize = Math.max(1, Math.floor(pageSize));

          const currentPageSize = store.get('pagination.pageSize') as number;
          if (pageSize === currentPageSize) return;

          const currentPage = store.get('pagination.currentPage') as number;
          const currentFirstRow = currentPage * currentPageSize;
          const newPage = Math.floor(currentFirstRow / pageSize);

          store.set('pagination.pageSize', pageSize);
          store.set('pagination.currentPage', newPage);
          updatePaginationUI();
          store.exec('rendering:syncAfterPipeline');

          if (options.onPageChange) {
            options.onPageChange(store.get('pagination.currentPage') as number, pageSize);
          }
        },
        'pagination'
      );

      store.action('pagination:setContainers', layout.setContainers, 'pagination');
      store.action('pagination:update', updatePaginationUI, 'pagination');

      api.register('pagination', {
        goToPage: (page: number) => store.exec('pagination:goToPage', page),
        nextPage: () => store.exec('pagination:nextPage'),
        previousPage: () => store.exec('pagination:previousPage'),
        firstPage: () => store.exec('pagination:firstPage'),
        lastPage: () => store.exec('pagination:lastPage'),
        setPageSize: (size: number) => store.exec('pagination:setPageSize', size),
        getCurrentPage: () => store.get('pagination.currentPage'),
        getPageSize: () => store.get('pagination.pageSize'),
        getTotalPages: () => getTotalPages(),
        update: () => store.exec('pagination:update'),
        setContainers: (top: HTMLElement | null, bottom: HTMLElement | null) =>
          store.exec('pagination:setContainers', top, bottom),
      });

      return { teardown: [layout.destroy, () => paginator.destroy()] };
    },
  };
}
