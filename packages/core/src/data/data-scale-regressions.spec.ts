import { DataManager } from './data-manager';
import { GridDataModel } from './grid-data-model';
import { EventEmitter } from '../events/event-emitter';
import type { GridEvents } from '../events/grid-events';
import type { DataLoadRequest, DataLoadResponse } from '../types';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('DataManager scale & concurrency regressions', () => {
  it('loads concurrent independent ranges without dropping the earlier response', async () => {
    const r1 = deferred<DataLoadResponse>();
    const r2 = deferred<DataLoadResponse>();
    const callback = jest.fn((req: DataLoadRequest) =>
      req.startRow === 0 ? r1.promise : r2.promise
    );

    const events = new EventEmitter<GridEvents>();
    const loadingStarts: number[] = [];
    const loadingEnds: number[] = [];
    events.on('loading:start', () => loadingStarts.push(Date.now()));
    events.on('loading:end', () => loadingEnds.push(Date.now()));

    const manager = new DataManager({
      rowCount: 1000,
      events,
      modeConfig: { mode: 'backend', callback },
    });

    const p1 = manager.loadRange(0, 2);
    const p2 = manager.loadRange(10, 12);

    expect(callback).toHaveBeenCalledTimes(2);
    expect(manager.isDataLoading()).toBe(true);
    expect(manager.getPendingRequestCount()).toBe(2);
    expect(loadingStarts).toHaveLength(1);

    // Resolve second first — first must NOT be dropped and isLoading must stay true!
    r2.resolve({ data: [['r10'], ['r11']], startRow: 10, endRow: 12, totalRows: 1000 });
    await p2;

    expect(manager.isDataLoading()).toBe(true);
    expect(manager.getPendingRequestCount()).toBe(1);
    expect(loadingEnds).toHaveLength(0);
    expect(manager.getValue(10, 0)).toBe('r10');
    expect(manager.getValue(11, 0)).toBe('r11');

    // Resolve first — now both ranges are present and loading ends once!
    r1.resolve({ data: [['r0'], ['r1']], startRow: 0, endRow: 2, totalRows: 1000 });
    await p1;

    expect(manager.isDataLoading()).toBe(false);
    expect(manager.getPendingRequestCount()).toBe(0);
    expect(loadingEnds).toHaveLength(1);
    expect(manager.getValue(0, 0)).toBe('r0');
    expect(manager.getValue(1, 0)).toBe('r1');
    expect(manager.getValue(10, 0)).toBe('r10');
  });

  it('handles huge rowCount (50M) without dense array allocation', async () => {
    const HUGE_ROWS = 50_000_000;
    const manager = new DataManager({
      rowCount: HUGE_ROWS,
      modeConfig: {
        mode: 'backend',
        callback: async (req) => ({
          data: [['row-last']],
          startRow: req.startRow,
          endRow: req.startRow + 1,
          totalRows: HUGE_ROWS,
        }),
      },
    });

    expect(manager.getTotalRows()).toBe(HUGE_ROWS);
    await manager.loadRange(HUGE_ROWS - 1, HUGE_ROWS);
    expect(manager.getValue(HUGE_ROWS - 1, 0)).toBe('row-last');
    expect(manager.getValue(0, 0)).toBeUndefined();
    expect(manager.getData().length).toBeLessThan(1000);
  });

  it('cancels stale generation responses after clearCache / cancelPendingRequests', async () => {
    const stale = deferred<DataLoadResponse>();
    const manager = new DataManager({
      rowCount: 100,
      modeConfig: {
        mode: 'backend',
        callback: () => stale.promise,
      },
    });

    const p = manager.loadRange(0, 2);
    manager.cancelPendingRequests();

    stale.resolve({ data: [['stale0'], ['stale1']], startRow: 0, endRow: 2, totalRows: 100 });
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(manager.getValue(0, 0)).toBeUndefined();
    expect(manager.isDataLoading()).toBe(false);
  });

  it('tracks real LRU eviction and hitRate in cache stats', async () => {
    const callback = jest.fn(async (req: DataLoadRequest) => ({
      data: [[`r${req.startRow}`]],
      startRow: req.startRow,
      endRow: req.startRow + 1,
      totalRows: 100,
    }));

    const manager = new DataManager({
      rowCount: 100,
      modeConfig: { mode: 'backend', callback },
    });
    manager.setMaxCacheSize(2);

    await manager.loadRange(0, 1); // miss
    await manager.loadRange(1, 2); // miss
    await manager.loadRange(0, 1); // hit (makes 0 most recently used!)
    await manager.loadRange(2, 3); // miss -> evicts 1 (LRU), keeps 0 and 2

    const stats = manager.getCacheStats();
    expect(stats.size).toBe(2);
    expect(stats.hitRate).toBeCloseTo(1 / 4, 4);

    // 0 should still be cached (no new callback call)
    const callsBefore = callback.mock.calls.length;
    await manager.loadRange(0, 1);
    expect(callback).toHaveBeenCalledTimes(callsBefore);

    // 1 was evicted, so loading it must hit backend again
    await manager.loadRange(1, 2);
    expect(callback).toHaveBeenCalledTimes(callsBefore + 1);
  });
});

describe('GridDataModel.setData(Map) double events regression', () => {
  it('emits only bulkChange and dataLoad (no per-cell change events)', () => {
    const model = new GridDataModel({ rowCount: 5, colCount: 5, storage: 'sparse' });
    const changeSpy = jest.fn();
    const bulkSpy = jest.fn();
    const loadSpy = jest.fn();

    model.events?.on('change', changeSpy);
    model.events?.on('bulkChange', bulkSpy);
    model.events?.on('dataLoad', loadSpy);

    const updates = new Map<string, any>([
      ['0,0', 'a'],
      ['1,2', 'b'],
    ]);
    model.setData(updates);

    expect(changeSpy).not.toHaveBeenCalled();
    expect(bulkSpy).toHaveBeenCalledTimes(1);
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(model.getValue(0, 0)).toBe('a');
    expect(model.getValue(1, 2)).toBe('b');
  });
});
