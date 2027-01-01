import { GridStoreImpl } from '../../reactive/store';
import { GridApiImpl } from '../../grid/grid-api';
import { EventEmitter } from '../../events/event-emitter';
import { ViewportModel } from '../../features/viewport/viewport-model';
import { VirtualScroller } from '../../rendering/virtual-scroller';
import { createInfiniteScrollPlugin } from './infinite-scroll-plugin';
import type { GridEvents } from '../../events/grid-events';

function makeHarness(initialRows: any[][], opts?: { enableSlidingWindow?: boolean; windowSize?: number; pruneThreshold?: number }) {
  const store = new GridStoreImpl();
  const events = new EventEmitter<GridEvents>();
  const api = new GridApiImpl(store, events);
  const viewportModel = new ViewportModel();
  const data = initialRows.slice();
  let rowCount = data.length;
  const scroller = new VirtualScroller({
    rowCount,
    colCount: 2,
    rowHeight: 30,
    colWidth: 100,
    viewportWidth: 400,
    viewportHeight: 300,
  });

  store.extend('scroll.top', 0, 'scroll');
  store.extend('scroll.left', 0, 'scroll');
  store.extend('selection.ranges', [], 'selection');
  store.extend('selection.active', null, 'selection');
  store.extend('editing.active', null, 'editing');

  let batchIndex = 0;
  const setDataSpy = jest.fn((next: any[][]) => {
    // Track reference reuse (in-place append avoids O(n²) cloning)
    dataRefHistory.push(next);
  });
  const dataRefHistory: any[][][] = [];
  const onDataPruned = jest.fn();

  const plugin = createInfiniteScrollPlugin({
    enabled: true,
    threshold: 5,
    enableSlidingWindow: opts?.enableSlidingWindow ?? false,
    windowSize: opts?.windowSize ?? 10,
    pruneThreshold: opts?.pruneThreshold ?? 12,
    onLoadMoreRows: async () => {
      batchIndex += 1;
      return Array.from({ length: 6 }, (_, i) => [`b${batchIndex}-r${i}`, i]);
    },
    onDataPruned,
    getViewportModel: () => viewportModel,
    getScroller: () => scroller,
    getDOM: () => ({ updateCanvasSize: jest.fn() }),
    setData: setDataSpy,
    refresh: jest.fn(),
    getState: () => ({ data, rowCount }),
    setRowCount: (count: number) => {
      rowCount = count;
    },
  });

  const mockOpts = {} as any;
  const disposable = plugin.setup(store, api, {
    options: mockOpts,
    getOptions: () => mockOpts,
    getOptionsSnapshot: () => mockOpts,
    subscribeOptions: () => () => {},
    updateOptions: () => null,
  });
  store.exec('infiniteScroll:init', data.length);
  store.exec('infiniteScroll:setup');

  return {
    store,
    api,
    viewportModel,
    data,
    dataRefHistory,
    setDataSpy,
    onDataPruned,
    getRowCount: () => rowCount,
    dispose: () => {
      if (disposable && 'teardown' in disposable) {
        disposable.teardown.forEach((fn) => fn());
      }
    },
  };
}

describe('InfiniteScrollPlugin sliding window & O(n) append', () => {
  it('appends rows in-place avoiding O(n²) array cloning', async () => {
    const initial = Array.from({ length: 10 }, (_, i) => [`init-${i}`, i]);
    const h = makeHarness(initial);

    h.viewportModel.setRange({ startRow: 0, endRow: 8, startCol: 0, endCol: 2 }, { top: 0, left: 0 });
    await Promise.resolve();
    await Promise.resolve();

    expect(h.data.length).toBe(16);
    expect(h.dataRefHistory[0]).toBe(h.data);
    expect(h.getRowCount()).toBe(16);
    h.dispose();
  });

  it('adjusts scroll, selection, and editing coordinates when sliding window prunes rows', async () => {
    const initial = Array.from({ length: 10 }, (_, i) => [`init-${i}`, i]);
    const h = makeHarness(initial, {
      enableSlidingWindow: true,
      windowSize: 10,
      pruneThreshold: 12,
    });

    // 10 + 6 = 16 > 12 -> prunes 6 rows (rowsToRemove = 6, prunedHeight = 180)
    h.store.set('scroll.top', 240);
    h.store.set('selection.ranges', [
      { startRow: 2, endRow: 4, startCol: 0, endCol: 1 }, // completely pruned
      { startRow: 5, endRow: 8, startCol: 0, endCol: 1 }, // partially pruned -> [0, 2]
      { startRow: 8, endRow: 9, startCol: 0, endCol: 1 }, // shifted -> [2, 3]
    ]);
    h.store.set('selection.active', { row: 8, col: 1 });
    h.store.set('editing.active', { row: 7, col: 0 });

    h.viewportModel.setRange({ startRow: 0, endRow: 8, startCol: 0, endCol: 2 }, { top: 240, left: 0 });
    await Promise.resolve();
    await Promise.resolve();

    expect(h.onDataPruned).toHaveBeenCalledWith(6, 6);
    expect(h.data.length).toBe(10);
    expect(h.store.get('scroll.top')).toBe(60); // 240 - 6*30
    expect(h.store.get('selection.ranges')).toEqual([
      { startRow: 0, endRow: 2, startCol: 0, endCol: 1 },
      { startRow: 2, endRow: 3, startCol: 0, endCol: 1 },
    ]);
    expect(h.store.get('selection.active')).toEqual({ row: 2, col: 1 });
    expect(h.store.get('editing.active')).toEqual({ row: 1, col: 0 });
    h.dispose();
  });
});
