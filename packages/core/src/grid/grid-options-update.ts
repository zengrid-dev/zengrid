import { layoutViewportTop } from '../plugins/dom/viewport-insets';
import { installFilterUI } from './grid-setup-extras';
import type { GridOptions } from '../types';
import type { GridEngineBridge } from './engine-bridge.types';
import type { SlimGridContext } from './grid-context';

/** Apply structural/layout updates after `optionsManager.update(...)`. */
export function applyGridOptionUpdates(
  ctx: SlimGridContext,
  engineBridge: GridEngineBridge,
  options: Partial<GridOptions>
): void {
  const current = ctx.optionsManager.getOptions();
  const replaceColumns = 'columns' in options && current.columns !== options.columns;
  if (replaceColumns && options.colCount === undefined && options.columns) {
    options = { ...options, colCount: options.columns.length };
  }
  // Option subscribers may immediately run a query. Bind the new layout before they read it.
  if (replaceColumns || ('colCount' in options && current.colCount !== options.colCount)) {
    engineBridge.syncColumns(
      replaceColumns ? options.columns : current.columns,
      options.colCount ?? current.colCount
    );
  }
  const priorView = replaceColumns ? ctx.store.getUnphased('rows.viewIndices') : undefined;
  const change = ctx.optionsManager.update(options);
  if (!change) return;

  const changed = new Set(change.changedKeys);
  if (changed.has('rowCount') && typeof change.currentOptions.rowCount === 'number') {
    engineBridge.syncRowCount(change.currentOptions.rowCount);
  }
  if (changed.has('getRowId') || changed.has('getRowVersion'))
    engineBridge.mutations.invalidateCoords();
  if (
    changed.has('editing') &&
    ctx.store.hasAction('editing:reconfigure') &&
    (['editType', 'invalidEditMode', 'singleClick', 'stopEditingWhenCellsLoseFocus'] as const).some(
      (key) => current.editing?.[key] !== change.previousOptions.editing?.[key]
    )
  ) {
    ctx.store.exec('editing:reconfigure');
  }
  if (changed.has('pagination') && ctx.store.hasAction('pagination:setPageSize')) {
    const size = current.pagination?.pageSize;
    if (size && size !== change.previousOptions.pagination?.pageSize)
      ctx.store.exec('pagination:setPageSize', size);
  }
  const hasModel = ctx.gridApi.getMethod('column', 'getModel')?.();
  if (replaceColumns && !ctx.pluginHost.has('filter-ui') && current.columns?.length) {
    installFilterUI(ctx, {
      getColumnModel: () => ctx.gridApi.getMethod('column', 'getModel')?.(),
      getDataAccessor: () => engineBridge.accessor,
    });
    if (ctx.gridApi.getMethod('lifecycle', 'isRendered')?.()) {
      ctx.store.exec('filterUI:attach', ctx.container, ctx.events);
    }
  }
  if (changed.has('colWidth') && !replaceColumns && hasModel) ctx.store.exec('column:setup');
  if (
    replaceColumns &&
    (hasModel || (current.columns?.length && ctx.gridApi.getMethod('lifecycle', 'isRendered')?.()))
  ) {
    // The live model updates its header, handles and viewport together.
    ctx.store.exec('column:setup');
    if (!hasModel) ctx.store.exec('lifecycle:bindColumns');
    // Rebinding a predicate can bring rows back into a previously empty view.
    if (
      priorView !== ctx.store.getUnphased('rows.viewIndices') &&
      ctx.store.hasAction('rendering:syncAfterPipeline')
    ) {
      ctx.store.exec('rendering:syncAfterPipeline');
    }
    if (change.changedKeys.every((key) => key === 'columns' || key === 'colCount')) return;
  }
  if (
    change.changedKeys.some(
      (key) =>
        [
          'rowHeight',
          'rowHeightMode',
          'rowHeightConfig',
          'overscanRows',
          'overscanCols',
          'cellOverflow',
          'enableCellPooling',
          'spanProvider',
          'rowStyleProvider',
          'cellStyleProvider',
          'fullWidthProvider',
        ].includes(key) ||
        (key === 'colWidth' && !hasModel)
    ) &&
    ctx.store.hasAction('rendering:reconfigure')
  ) {
    ctx.store.exec('rendering:reconfigure');
  }
  if (changed.has('headerHeight') && ctx.store.hasAction('header:refresh')) {
    ctx.store.exec('header:refresh');
    const viewport = ctx.store.get('dom.viewport') as HTMLElement | null;
    if (viewport) layoutViewportTop(viewport);
  }
  if (
    (changed.has('columns') || changed.has('colWidth')) &&
    ctx.store.hasAction('column:updateResizeHandles')
  ) {
    ctx.store.exec('column:updateResizeHandles');
  }
  if (ctx.store.hasAction('rendering:updateScroller')) {
    ctx.store.exec('rendering:updateScroller');
  }
  if (ctx.store.hasAction('rendering:refresh')) {
    ctx.store.exec('rendering:refresh');
  }
}
