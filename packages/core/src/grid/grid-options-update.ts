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
    if (!changed.has('headerHeight') && !changed.has('rowCount')) return;
  }
  if (changed.has('headerHeight') && ctx.store.hasAction('header:refresh')) {
    ctx.store.exec('header:refresh');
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
