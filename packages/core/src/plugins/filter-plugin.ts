import type { GridPlugin, PluginDisposable } from '../reactive/types';
import type { ColumnDef, FilterCondition, FilterExpression, FilterModel } from '../types';
import type { FieldFilterState } from '../features/filtering/types';
import { resolveQueryExecutionMode } from '../grid/query-mode';
import { createFilterPipeline } from './filter/filter-pipeline';

export interface FilterPluginOptions {
  colCount?: number;
  columns?: ColumnDef[];
  enableExport?: boolean;
  usePipeline?: boolean;
}

export function createFilterPlugin(options?: FilterPluginOptions): GridPlugin {
  return {
    name: 'filter',
    phase: 20,
    dependencies: ['core'],
    setup(store, api, context): PluginDisposable {
      store.extend('filter.state', [], 'filter');
      store.extend('filter.ast', null, 'filter');
      store.extend('filter.quickFilter', { query: '', columns: null as number[] | null }, 'filter');
      store.extend('filter.expression', null as FilterExpression | null, 'filter');
      store.extend('pipeline.filter', undefined, 'filter', 20);

      const pipeline = createFilterPipeline(store, api, context, options);
      function setQuick(query?: string, columns?: number[]): void {
        pipeline.quick.set(query ?? '', columns);
        store.set('filter.quickFilter', pipeline.quick.snapshot());
      }

      function onChange<Args extends unknown[]>(
        name: string,
        update: (...args: Args) => void
      ): void {
        store.action(
          name,
          (...args: Args) => {
            const prev = pipeline.manager.getFilterState();
            update(...args);
            pipeline.apply();
            api.fireEvent('filter:change', {
              filterState: pipeline.manager.getFilterState(),
              previousFilterState: prev,
            });
          },
          'filter'
        );
      }

      onChange(
        'filter:setColumn',
        (col: number, conditions: FilterCondition[], logic: 'AND' | 'OR' = 'AND') =>
          pipeline.manager.setColumnFilter(col, conditions, logic)
      );
      onChange('filter:clear', () => {
        pipeline.manager.clearAll();
        setQuick();
      });
      onChange('filter:clearColumn', (col: number) => pipeline.manager.clearColumnFilter(col));
      onChange('filter:setQuickFilter', setQuick);
      onChange('filter:clearQuickFilter', () => setQuick());
      onChange('filter:setState', (models: FilterModel[]) => {
        pipeline.manager.clearAll();
        pipeline.restoreModels(models);
      });
      onChange('filter:setFieldState', (state: FieldFilterState) =>
        pipeline.manager.setFieldFilter(state)
      );
      store.action('filter:reapply', pipeline.run, 'filter');
      store.action('filter:init', pipeline.init, 'filter');
      store.action('filter:invalidateRows', pipeline.invalidateRows, 'filter');

      api.register('filter', {
        setColumnFilter: (col: number, conds: FilterCondition[], logic?: 'AND' | 'OR') =>
          store.exec('filter:setColumn', col, conds, logic),
        setFieldFilterState: (state: FieldFilterState) => store.exec('filter:setFieldState', state),
        clearColumnFilter: (col: number) => store.exec('filter:clearColumn', col),
        clear: () => store.exec('filter:clear'),
        reapply: () => store.exec('filter:reapply'),
        getState: () => store.get('filter.state'),
        hasActiveFilters: () => pipeline.manager.hasActiveFilters() || pipeline.quick.active,
        getFieldFilterState: () => pipeline.manager.getFieldFilterState(),
        getFilterExports: () => pipeline.manager.getFilterExport(),
        getQuickFilter: () => store.get('filter.quickFilter'),
        getExpression: () => store.get('filter.expression'),
        getMode: () => resolveQueryExecutionMode(context.options.dataMode),
      });

      return { teardown: pipeline.teardown };
    },
  };
}
