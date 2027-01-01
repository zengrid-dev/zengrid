import type { GridStore, GridApi } from '../../reactive/types';
import type { LifecyclePluginOptions } from './lifecycle-plugin';

/** Shared by first render and the first schema arriving after a positional render. */
export function bindColumnInteractions(
  store: GridStore,
  api: GridApi,
  opts: LifecyclePluginOptions
): void {
  const { options } = opts;
  const resizable = options.enableColumnResize !== false;
  const draggable = options.enableColumnDrag !== false;
  if (resizable && store.hasAction('column:initResize')) store.exec('column:initResize');
  if (!opts.getColumnModel()) return;
  if (draggable) store.exec('column:initDrag');
  store.exec('header:initialize');
  store.exec('header:render');
  const header = api.getMethod('header', 'getHeaderCellsContainer')?.();
  if (!header) return;
  if (resizable) store.exec('column:attachResize', header);
  if (draggable) store.exec('column:attachDrag', header);
}
