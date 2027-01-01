import { GridStoreImpl } from '../../reactive/store';
import { GridApiImpl } from '../../grid/grid-api';
import { EventEmitter } from '../../events/event-emitter';
import { createDataPlugin } from '../data-plugin';
import { createGridEngineBridge } from '../../grid/engine-bridge';
import type { GridEvents } from '../../events/grid-events';
import type { DataLoadRequest, DataLoadResponse, GridOptions, GridState } from '../../types';
import type { DataAccessor } from '../../data/data-accessor/data-accessor.interface';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setupDataPluginTest(
  callback: (req: DataLoadRequest) => Promise<DataLoadResponse>,
  extraOptions?: Partial<GridOptions>
) {
  const options: GridOptions = {
    rowCount: 100,
    colCount: 2,
    rowHeight: 30,
    colWidth: 100,
    dataMode: 'backend',
    columns: [
      { field: 'id', header: 'ID' },
      { field: 'name', header: 'Name' },
    ],
    getRowId: (row: any) => (Array.isArray(row) ? row[0] : row.id),
    onDataRequest: callback,
    ...extraOptions,
  };

  const state: GridState = {
    data: [],
    selection: [],
    activeCell: null,
    scrollPosition: { top: 0, left: 0 },
    editingCell: null,
  };

  const container = document.createElement('div');
  const events = new EventEmitter<GridEvents>();
  const store = new GridStoreImpl();
  const api = new GridApiImpl(store, events);
  const engineBridge = createGridEngineBridge({
    options,
    store,
    isDestroyed: () => false,
  });

  let activeAccessor: DataAccessor | null = null;
  const refreshSpy = jest.fn();
  const renderCellsSpy = jest.fn();

  store.extend('rows.raw', [], 'core');
  store.action('core:setData', () => {}, 'core');
  store.action('rendering:setRowCount', () => {}, 'rendering');
  store.action('rendering:updateCanvasSize', () => {}, 'rendering');
  store.action('rendering:clearCache', () => {}, 'rendering');
  store.action('rendering:renderCells', renderCellsSpy, 'rendering');
  store.action('rendering:refresh', refreshSpy, 'rendering');
  api.register('lifecycle', { isRendered: () => true });

  const plugin = createDataPlugin({
    options,
    state,
    container,
    events,
    engineBridge,
    setDataAccessor: (da: DataAccessor | null) => {
      activeAccessor = da;
    },
  });

  const disposable = plugin.setup(store, api, {
    options,
    getOptions: () => options,
    getOptionsSnapshot: () => ({ ...options }),
    subscribeOptions: () => () => {},
    updateOptions: (patch) => {
      const previousOptions = { ...options };
      Object.assign(options, patch);
      return {
        currentOptions: options,
        previousOptions,
        changedKeys: Object.keys(patch) as Array<keyof GridOptions>,
        patch,
      };
    },
  });

  return {
    options,
    state,
    events,
    store,
    api,
    engineBridge,
    refreshSpy,
    renderCellsSpy,
    getAccessor: () => activeAccessor,
    dispose: () => {
      if (disposable && 'teardown' in disposable) {
        disposable.teardown.forEach((fn) => fn());
      }
      engineBridge.dispose();
    },
  };
}

describe('data-plugin scale, generation guard & engineBridge integration', () => {
  it('ignores stale generation response after refresh()', async () => {
    const first = deferred<DataLoadResponse>();
    const second = deferred<DataLoadResponse>();
    let call = 0;

    const t = setupDataPluginTest(() => {
      call += 1;
      return call === 1 ? first.promise : second.promise;
    });

    const dataApi = t.api.getMethod('data', 'ensureVisibleRange') as Function;
    const refreshApi = t.api.getMethod('data', 'refresh') as Function;

    const p1 = dataApi('scroll', { startRow: 0, endRow: 2 });
    const p2 = refreshApi();

    second.resolve({
      data: [['new-1', 'Fresh'], ['new-2', 'Data']],
      startRow: 0,
      endRow: 2,
      totalRows: 100,
    });
    await p2;

    // Stale first response arrives later — must NOT overwrite fresh data!
    first.resolve({
      data: [['old-1', 'Stale'], ['old-2', 'Stale']],
      startRow: 0,
      endRow: 2,
      totalRows: 100,
    });
    await p1;

    expect(t.getAccessor()?.getValue(0, 1)).toBe('Fresh');
    t.dispose();
  });

  it('triggers only one render pass per chunk replacement (not renderCells + refresh)', async () => {
    const t = setupDataPluginTest(async (req) => ({
      data: [['id-1', 'Alice'], ['id-2', 'Bob']],
      startRow: req.startRow,
      endRow: req.startRow + 2,
      totalRows: 200, // totalRows changed from 100 -> 200
    }));

    t.refreshSpy.mockClear();
    t.renderCellsSpy.mockClear();

    const dataApi = t.api.getMethod('data', 'ensureVisibleRange') as Function;
    await dataApi('scroll', { startRow: 0, endRow: 2 });

    expect(t.refreshSpy.mock.calls.length + t.renderCellsSpy.mock.calls.length).toBe(1);
    t.dispose();
  });

  it('integrates with engineBridge for effective values and stable row IDs on server path', async () => {
    const t = setupDataPluginTest(async (req) => ({
      data: [['usr-42', 'Alice'], ['usr-99', 'Bob']],
      startRow: req.startRow,
      endRow: req.startRow + 2,
      totalRows: 2,
    }));

    const dataApi = t.api.getMethod('data', 'ensureVisibleRange') as Function;
    await dataApi('scroll', { startRow: 0, endRow: 2 });

    // Stable row id resolved from engineBridge accessor
    const accessor = t.getAccessor() as any;
    expect(accessor.resolveRowId(0)).toBe('usr-42');
    expect(accessor.getValue(0, 1)).toBe('Alice');

    // Stage an engine patch for row 'usr-42' field 'name' via the mutation contract
    t.engineBridge.mutations.proposeCell(
      {
        sourceRow: 0,
        col: 1,
        value: 'Alice (Edited)',
      },
      { origin: 'human', actor: 'tester' }
    );
    // Effective value reflects the staged patch!
    expect(accessor.getValue(0, 1)).toBe('Alice (Edited)');
    expect(accessor.getValue(1, 1)).toBe('Bob');
    t.dispose();
  });

  it('delegates sort/filter query state and keeps effective values aligned on sorted/filtered view coords', async () => {
    const requests: DataLoadRequest[] = [];
    const t = setupDataPluginTest(
      async (req) => {
        requests.push(req);
        return {
          data: [['usr-2', 'Bob'], ['usr-1', 'Alice']],
          startRow: req.startRow,
          endRow: req.startRow + 2,
          totalRows: 2,
        };
      }
    );

    t.store.extend('sort.state', [{ column: 1, direction: 'desc' }], 'sort');
    t.store.extend(
      'filter.ast',
      {
        version: 1,
        root: {
          kind: 'group',
          logic: 'AND',
          source: 'api',
          children: [],
        },
      },
      'filter'
    );
    t.store.extend('rows.viewIndices', [1, 0], 'core');

    const dataApi = t.api.getMethod('data', 'ensureVisibleRange') as Function;
    await dataApi('scroll', { startRow: 0, endRow: 2 });

    // Query delegates sort state to server
    expect(requests[0].query?.sort).toBeDefined();

    // Mutate via view row 0 -> maps to source row 1 ('usr-1', 'Alice')
    t.engineBridge.mutations.proposeCell(
      {
        viewRow: 0,
        col: 1,
        value: 'Alice (Sorted View Edit)',
      },
      { origin: 'human', actor: 'tester' }
    );

    const accessor = t.getAccessor() as any;
    expect(accessor.resolveRowId(1)).toBe('usr-1');
    expect(accessor.getValue(1, 1)).toBe('Alice (Sorted View Edit)');
    expect(accessor.getValue(0, 1)).toBe('Bob');
    t.dispose();
  });
});
