import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import { GridFilterUI } from './grid-filter-ui';
import type { ColumnDef, FilterExpression, FilterModel } from '../../types';
import type { ColumnModel } from '../../features/columns/column-model';

export interface FilterUIPluginOptions {
  getColumns: () => ColumnDef[] | undefined;
  getColumnDef: (dataCol: number) => ColumnDef | undefined;
  getColumnModel: () => ColumnModel | null;
  getContainer: () => HTMLElement;
  getDataAccessor?: () => import('../../data/data-accessor').DataAccessor | null;
}

export function createFilterUIPlugin(options: FilterUIPluginOptions): GridPlugin {
  return {
    name: 'filter-ui',
    phase: 25,
    dependencies: ['filter'],
    setup(store, api, context): PluginDisposable {
      let customization = context.getOptions().filterPopup;
      let filterUI: GridFilterUI | null = null;

      store.action(
        'filterUI:attach',
        (container: HTMLElement, events: any) => {
          if (filterUI) {
            filterUI.destroy();
          }

          filterUI = new GridFilterUI({
            container,
            events,
            customization,
            columns: options.getColumns(),
            getFilterState: () => store.get('filter.state') as FilterModel[],
            getFilterExpression: () => store.get('filter.expression') as FilterExpression | null,
            setColumnFilter: (column, conditions, logic) => {
              store.exec('filter:setColumn', column, conditions, logic ?? 'AND');
            },
            setFieldState: (state) => {
              store.exec('filter:setFieldState', state);
            },
            clearColumnFilter: (column) => {
              store.exec('filter:clearColumn', column);
            },
            getColumnValues: (dataCol: number) => {
              const accessor = options.getDataAccessor?.();
              const raw = (store.get('rows.raw') as unknown[][]) ?? [];
              const values = new Array(raw.length);
              for (let row = 0; row < raw.length; row++) {
                values[row] = accessor ? accessor.getValue(row, dataCol) : raw[row]?.[dataCol];
              }
              return values;
            },
            clearQuickFilter: () => {
              store.exec('filter:clearQuickFilter');
            },
            clearAllFilters: () => {
              store.exec('filter:clear');
            },
            getColumnDef: options.getColumnDef,
            mapVisualToDataCol: (visualCol: number) => {
              const columnModel = options.getColumnModel();
              if (columnModel) {
                const orderedColumns = columnModel.getVisibleColumnsInOrder();
                if (orderedColumns[visualCol]) {
                  return orderedColumns[visualCol].dataIndex;
                }
              }
              return visualCol;
            },
          });
        },
        'filter-ui'
      );

      const unsubscribeOptions = context.subscribeOptions((change) => {
        if (change.changedKeys.includes('filterPopup'))
          setCustomization(change.currentOptions.filterPopup);
        if (!change.changedKeys.includes('columns')) {
          return;
        }

        filterUI?.setColumns(options.getColumns() ?? []);
      });

      function setCustomization(next: typeof customization) {
        customization = next;
        filterUI?.setCustomization(next);
      }

      api.register('filterUI', {
        setCustomization,
        destroy: () => {
          if (filterUI) {
            filterUI.destroy();
            filterUI = null;
          }
        },
      });

      return {
        teardown: [
          unsubscribeOptions,
          () => {
            if (filterUI) {
              filterUI.destroy();
              filterUI = null;
            }
          },
        ],
      };
    },
  };
}
