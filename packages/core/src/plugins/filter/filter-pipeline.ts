import type { GridApi, GridPluginSetupContext, GridStore } from '../../reactive/types';
import type { FilterCondition, FilterModel } from '../../types';
import type { DataAccessor } from '../../data/data-accessor/data-accessor.interface';
import { buildUnexecutableFilterError } from '../../features/filtering/filter-execution-error';
import { FilterManager } from '../../features/filtering/filter-manager';
import { buildModelFilterExpression } from '../../features/filtering/filter-expression';
import type { FilterPluginOptions } from '../filter-plugin';
import { queryColumnRemap } from '../query-column-remap';
import { QuickFilterIndex } from './quick-filter-index';

export function createFilterPipeline(
  store: GridStore,
  api: GridApi,
  context: GridPluginSetupContext,
  options?: FilterPluginOptions
) {
  const frontend = options?.usePipeline !== false;
  const getColumns = () => context.options.columns ?? options?.columns;
  const getColCount = () => context.options.colCount ?? options?.colCount ?? 0;
  const quick = new QuickFilterIndex();
  let accessor: DataAccessor | null = null;
  let columnCount = getColCount();
  let raw = store.get('rows.raw') as unknown[][];
  const read = (row: number, col: number) =>
    accessor ? accessor.getValue(row, col) : raw[row]?.[col];

  function createManager(): FilterManager {
    return new FilterManager({
      colCount: columnCount,
      getValue: read,
      columns: getColumns(),
      enableExport: options?.enableExport ?? true,
    });
  }

  let mgr = createManager();
  const active = () => mgr.hasStructuredFilters() || quick.active;

  function persistState(): void {
    const hasExport = mgr.hasExportManager();
    const models = mgr.getFilterState();
    const expression = buildModelFilterExpression({
      models,
      quickFilter: quick.snapshot(),
      fieldState: hasExport ? mgr.getFieldFilterState() : null,
      filterExport: hasExport ? mgr.getFilterExport() : null,
      ast: mgr.getFilterAst(),
      columns: getColumns(),
    });
    store.set('filter.state', models);
    store.set('filter.ast', expression.ast ?? null);
    store.set('filter.expression', expression);
  }

  function invalidate(rows?: readonly number[]): void {
    quick.invalidate(rows);
    mgr.clearOptimizations();
  }

  function run(): void {
    if (!frontend || !active()) {
      store.set('pipeline.filter', undefined);
      return;
    }
    if (mgr.hasUnexecutableFilters()) {
      const error = buildUnexecutableFilterError(mgr.getAstExecutionWarnings());
      api.fireEvent('filter:error', { timestamp: Date.now(), error });
      throw error;
    }

    if (!accessor && raw !== store.get('rows.raw')) {
      raw = store.get('rows.raw') as unknown[][];
      invalidate();
    }

    let result = (store.getUnphased('pipeline.sort') ?? store.get('rows.indices')) as number[];
    if (mgr.hasStructuredFilters()) {
      const visible = new Set(mgr.getVisibleRows(store.get('rows.count') as number));
      result = result.filter((idx) => visible.has(idx));
    }
    result = quick.filter(result, getColumns()?.length || columnCount, read);
    const previous = store.getUnphased('pipeline.filter') as number[] | undefined;
    if (previous?.length === result.length && previous.every((row, i) => row === result[i])) return;
    store.set('pipeline.filter', result);
  }

  function apply(): void {
    persistState();
    run();
    const warnings = mgr.getAstProjectionWarnings();
    if (!frontend || !mgr.isUsingAstExecution() || !warnings.length) return;
    console.warn(
      'FilterPlugin: filter.state is a compatibility projection for structured filters. ' +
        'Use filter.ast for the canonical frontend/backend contract.'
    );
    for (const warning of warnings) console.warn(`FilterPlugin: ${warning}`);
  }

  function restoreModels(models: FilterModel[]): void {
    for (const model of models) {
      mgr.setColumnFilter(
        model.column,
        model.conditions as FilterCondition[],
        model.logic ?? 'AND'
      );
    }
  }

  function rebind(
    count: number,
    source?: DataAccessor | null,
    remap?: ReturnType<typeof queryColumnRemap>
  ): void {
    const models = mgr.getFilterState();
    // Grouped field predicates may have no lossless FilterModel projection.
    const field =
      mgr.hasExportManager() && (mgr.isUsingAstExecution() || mgr.hasUnexecutableFilters())
        ? mgr.getFieldFilterState()
        : null;
    mgr.destroy();
    columnCount = count;
    accessor = source ?? null;
    raw = store.get('rows.raw') as unknown[][];
    mgr = createManager();
    if (field && mgr.hasExportManager()) mgr.setFieldFilter(remap ? remap.fields(field) : field);
    else restoreModels(remap ? remap.models(models) : models);
    quick.invalidate();
    apply();
  }

  function invalidateRows(rows?: readonly number[]): void {
    if (!frontend) return;
    invalidate(rows);
    // A rejected filter expression already emitted filter:error. Do not
    // turn that previous failure into an exception during a later edit.
    if (active() && !mgr.hasUnexecutableFilters()) run();
  }

  const unsubscribe = context.subscribeOptions((change) => {
    const { changedKeys } = change;
    if (!changedKeys.includes('columns') && !changedKeys.includes('colCount')) return;
    const remap = queryColumnRemap(change);
    const { query, columns } = quick.snapshot();
    if (columns?.length) {
      const scope = columns.map(remap.index).filter((i): i is number => i !== undefined);
      // A missing explicit scope must not become an all-column text search.
      if (scope.length) quick.set(query, scope);
      else quick.set();
      store.set('filter.quickFilter', quick.snapshot());
    }
    rebind(getColCount(), accessor, remap);
  });

  persistState();
  return {
    get manager() {
      return mgr;
    },
    quick,
    init: rebind,
    apply,
    restoreModels,
    invalidateRows,
    run,
    teardown: [
      unsubscribe,
      () => {
        quick.invalidate();
        mgr.destroy();
      },
    ],
  };
}
