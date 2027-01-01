import { attachCellEvents, type SelectionAttachOptions } from '../selection/cell-events';
import type { GridStore, GridApi } from '../../reactive/types';
import type { LifecyclePluginOptions } from './lifecycle-plugin';

export function renderViewport(
  store: GridStore,
  api: GridApi,
  { state, options }: LifecyclePluginOptions
) {
  // Render visible cells
  store.exec('rendering:updateCanvasSize');
  store.exec('rendering:renderCells', state.scrollPosition.top, state.scrollPosition.left);

  // Auto-fit columns on load
  if (options.columnResize?.autoFitOnLoad) {
    store.exec('column:autoFitAll');
  }

  // Update viewport range
  const renderingApi = api.getMethod('rendering', 'getVisibleRange');
  if (store.hasAction('viewport:updateRange') && renderingApi) {
    const initialRange = renderingApi();
    if (initialRange) store.exec('viewport:updateRange', initialRange);
  }

  // Update pagination
  if (store.hasAction('pagination:update')) {
    store.exec('pagination:update');
  }

  const ensureDataRange = api.getMethod('data', 'ensureVisibleRange');
  if (ensureDataRange) {
    void ensureDataRange('initial');
  }
}

export function bindSelection(
  store: GridStore,
  api: GridApi,
  opts: LifecyclePluginOptions,
  container: HTMLElement,
  eventUnsubs: Array<() => void>
) {
  const { options, state, events } = opts;
  const handlers: SelectionAttachOptions = {
    container,
    selectionType: options.selectionType ?? 'cell',
    enableMultiSelection: !!options.enableMultiSelection,
    rowCount: () => options.rowCount,
    getDataCol: (col) => opts.getColumnModel()?.getVisibleColumnsInOrder()[col]?.dataIndex ?? col,
    getDataValue: (row, col) => {
      const accessor = opts.getDataAccessor();
      return accessor?.getDisplayValue
        ? accessor.getDisplayValue(row, col)
        : accessor?.getValue(row, col);
    },
    getViewIndices: () => store.get('rows.viewIndices') as number[] | undefined,
    onCellClick: (...args) => options.onCellClick?.(...args),
    onCellDoubleClick: (...args) => options.onCellDoubleClick?.(...args),
    onCellContextMenu: (...args) => options.onCellContextMenu?.(...args),
  };
  if (store.hasAction('selection:attach')) {
    store.exec('selection:attach', handlers);
    // Sync selection state
    eventUnsubs.push(
      events.on('selection:change', (payload: any) => {
        state.selection = payload.ranges ?? [];
        opts.setSelectionChecker?.(payload.isSelected ?? null);
        if (options.onSelectionChange) options.onSelectionChange(state.selection);
        store.exec('rendering:refreshSelectionClasses');
        store.exec('lifecycle:updateHeaderCheckbox');
      })
    );
  } else eventUnsubs.push(attachCellEvents(api, handlers));
}

export function bindHeaderCheckbox(
  store: GridStore,
  { container, options, state }: LifecyclePluginOptions
) {
  store.action(
    'lifecycle:updateHeaderCheckbox',
    () => {
      const checkbox = container.querySelector(
        '.zg-header-checkbox-input'
      ) as HTMLInputElement | null;
      if (!checkbox) return;
      if (options.selectionType && options.selectionType !== 'row') {
        checkbox.indeterminate = false;
        checkbox.checked = false;
        return;
      }
      const rowCount = options.rowCount;
      const hasSelection = state.selection.length > 0;
      const hasFullRange = state.selection.some(
        (range) => range.startRow <= 0 && range.endRow >= rowCount - 1
      );
      checkbox.checked = hasFullRange;
      checkbox.indeterminate = hasSelection && !hasFullRange;
    },
    'lifecycle'
  );
}
