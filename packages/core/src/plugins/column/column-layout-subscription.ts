import type { ColumnModel } from '../../features/columns/column-model';
import type { ColumnEvent } from '../../features/columns/types';
import type { GridStore } from '../../reactive/types';

/** React to the final model state once, even when width events precede a visibility change. */
export function subscribeToColumnLayout(
  model: ColumnModel,
  store: GridStore,
  refreshColumns: () => void
): () => void {
  function indexVisibleColumns(): void {
    const viewByData = new Map<number, number>();
    model.getVisibleColumnsInOrder().forEach(({ dataIndex }, view) => {
      viewByData.set(dataIndex, view);
    });
    store.set('column.viewByData', viewByData);
  }
  indexVisibleColumns();

  function update(events: readonly ColumnEvent[]): void {
    let resized = false;
    for (const { type } of events) {
      if (type === 'definition' || type === 'visibility' || type === 'reorder') {
        indexVisibleColumns();
        refreshColumns();
        store.exec('rendering:clearCache');
        // updateScroller reads the new visible count and width provider before painting.
        store.exec('rendering:updateScroller');
        return;
      }
      if (type === 'width') resized = true;
    }
    if (resized) {
      store.exec('rendering:updateCanvasSize');
      store.exec('rendering:refresh');
    }
  }
  return model.subscribeAll({ onChange: (e) => update([e]), onBatchChange: update });
}
