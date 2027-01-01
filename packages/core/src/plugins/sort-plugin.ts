import { queryColumnRemap } from './query-column-remap';
import { toggleSortState } from './sort-toggle';
import type { GridPlugin, PluginDisposable } from '../reactive/types';
import { SortManager } from '../features/sorting/sort-manager';
import { normalizeSortState } from '../features/sorting/sort-request';
import type { ColumnDef, SortState } from '../types';
import type { DataAccessor } from '../data/data-accessor/data-accessor.interface';
import { resolveQueryExecutionMode } from '../grid/query-mode';

export interface SortPluginOptions {
  enableMultiSort?: boolean;
  initialSort?: SortState[];
  columns?: ColumnDef[];
  usePipeline?: boolean;
}

export function createSortPlugin(options?: SortPluginOptions): GridPlugin {
  return {
    name: 'sort',
    phase: 10,
    dependencies: ['core'],
    setup(store, api, context): PluginDisposable {
      const usePipeline = options?.usePipeline !== false;
      const initialSort = normalizeSortState(options?.initialSort ?? []);
      const enableMultiSort = options?.enableMultiSort ?? false;

      store.extend('sort.state', initialSort, 'sort');
      store.extend('pipeline.sort', undefined, 'sort', 10);

      function createManager(rowCount: number, dataAccessor?: DataAccessor | null): SortManager {
        return new SortManager({
          rowCount,
          getValue: dataAccessor
            ? (row, col) => dataAccessor.getValue(row, col)
            : (row, col) => (store.get('rows.raw') as unknown[][])[row]?.[col],
          enableMultiSort,
          initialSort: store.get('sort.state') as SortState[],
        });
      }

      let mgr = usePipeline ? createManager(store.get('rows.count') as number) : null;

      function getQueryMode(): 'frontend' | 'backend' {
        return resolveQueryExecutionMode(context.options.dataMode);
      }

      function syncToStore(): void {
        if (!usePipeline || !mgr) {
          store.set('pipeline.sort', undefined);
          return;
        }

        const state = mgr.getSortState();
        const map = mgr.getIndexMap();
        store.set('sort.state', state);
        store.set('pipeline.sort', map ? [...map.indices] : undefined);
      }

      function change(next: SortState[], previous: SortState[]): void {
        if (
          usePipeline &&
          store.getUnphased('pipeline.filter') &&
          store.hasAction('filter:reapply')
        ) {
          store.exec('filter:reapply');
        }
        api.fireEvent('sort:change', { sortState: next, previousSortState: previous });
      }

      function apply(next: SortState[]): void {
        const previous = store.get('sort.state') as SortState[];
        if (mgr) {
          mgr.updateRowCount(store.get('rows.count') as number);
          mgr.setSortState(next);
          syncToStore();
        } else {
          store.set('sort.state', next);
          store.set('pipeline.sort', undefined);
        }
        change(mgr?.getSortState() ?? next, previous);
      }

      store.action(
        'sort:toggle',
        (column: number, additive = false) => {
          const previous = store.get('sort.state') as SortState[];
          if (!mgr) {
            apply(toggleSortState(previous, column, enableMultiSort, additive));
            return;
          }
          mgr.updateRowCount(store.get('rows.count') as number);
          mgr.toggleSort(column, additive);
          syncToStore();
          change(mgr.getSortState(), previous);
        },
        'sort'
      );

      store.action('sort:apply', (state: SortState[]) => apply(normalizeSortState(state)), 'sort');
      store.action('sort:clear', () => apply([]), 'sort');

      store.action(
        'sort:init',
        (rowCount: number, dataAccessor?: DataAccessor | null) => {
          if (!usePipeline) return;
          mgr?.destroy();
          mgr = createManager(rowCount, dataAccessor);
          syncToStore();
        },
        'sort'
      );

      // A patch can change a direct sort key or an input of a calculated key.
      // The bridge invalidates filter membership after refreshing sort order.
      store.action(
        'sort:invalidateColumns',
        (changed?: readonly number[]) => {
          if (!mgr) return;
          const order = mgr.getSortState();
          const columns = context.options.columns ?? options?.columns;
          if (
            !order.some(
              ({ column }) => !changed || changed.includes(column) || columns?.[column]?.valueGetter
            )
          )
            return;
          mgr.setSortState(order);
          syncToStore();
        },
        'sort'
      );

      const unsubscribe = context.subscribeOptions((change) => {
        if (!change.changedKeys.includes('columns') && !change.changedKeys.includes('colCount'))
          return;
        const active = store.get('sort.state') as SortState[];
        if (!active.length) return;
        const next = normalizeSortState(queryColumnRemap(change).models(active));
        if (!mgr) {
          store.set('sort.state', next);
          return;
        }
        mgr.setSortState(next);
        syncToStore();
      });

      api.register('sort', {
        toggle: (col: number, additive?: boolean) => store.exec('sort:toggle', col, additive),
        apply: (state: SortState[]) => store.exec('sort:apply', state),
        clear: () => store.exec('sort:clear'),
        getState: () => store.get('sort.state'),
        getColumnSort: (column: number) => {
          const sortState = (store.get('sort.state') as SortState[]) ?? [];
          return sortState.find((entry) => entry.column === column)?.direction ?? null;
        },
        getIcons: () => ({ asc: '▲', desc: '▼' }),
        getMode: () => getQueryMode(),
      });

      if (usePipeline && initialSort.length) {
        syncToStore();
      }

      return {
        teardown: [unsubscribe, () => mgr?.destroy()],
      };
    },
  };
}
