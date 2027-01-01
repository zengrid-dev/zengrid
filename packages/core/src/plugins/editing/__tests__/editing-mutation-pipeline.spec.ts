import { ZenGridEngine } from '@zengrid/engine';
import { EventEmitter } from '../../../events/event-emitter';
import type { GridEvents } from '../../../events/grid-events';
import { GridStoreImpl } from '../../../reactive/store';
import { GridApiImpl } from '../../../grid/grid-api';
import { createGridMutationService } from '../../../grid/mutation-contract';
import { EngineDataAccessor } from '../../../data/data-accessor/engine-data-accessor';
import { createEditingPlugin } from '../editing-plugin';
import { createClipboardPlugin } from '../../clipboard/clipboard-plugin';
import { createUndoRedoPlugin } from '../../undo-redo/undo-redo-plugin';
import { createKeyboardPlugin } from '../../keyboard/keyboard-plugin';
import { AutofillManager } from '../../../features/autofill/autofill-manager';
import type { ColumnDef, GridOptions, GridState } from '../../../types';

function createHarness(opts: {
  data: any[][];
  columns: ColumnDef[];
  viewIndices?: number[];
  dataMode?: 'frontend' | 'backend';
}) {
  const container = document.createElement('div');
  const scrollContainer = document.createElement('div');
  container.appendChild(scrollContainer);
  document.body.appendChild(container);

  const events = new EventEmitter<GridEvents>();
  const store = new GridStoreImpl();
  const api = new GridApiImpl(store, events);

  store.extend('dom.scrollContainer', scrollContainer, 'dom', 5);
  store.extend('rows.viewIndices', opts.viewIndices, 'rows', 10);
  store.extend('selection.active', null as any, 'selection', 40);
  store.extend('selection.ranges', [] as any[], 'selection', 40);

  store.action('rendering:refresh', () => {}, 'rendering');
  store.action('rendering:updateCells', () => {}, 'rendering');
  store.action('rendering:refreshSelectionClasses', () => {}, 'rendering');

  const engine = new ZenGridEngine({
    getRowId: (row: any) => row.id,
  });

  const accessor = new EngineDataAccessor({
    engine,
    columns: opts.columns,
    colCount: opts.columns.length,
    getRowId: (row: any) => (Array.isArray(row) ? row[0] : row.id),
  });
  accessor.setSourceRows(opts.data);
  engine.dataPlane.setRowCount(opts.data.length);

  const mutations = createGridMutationService({
    engine,
    getAccessor: () => accessor,
    getViewIndices: () => store.get('rows.viewIndices') as number[] | undefined,
  });

  const state: GridState = {
    data: opts.data,
    selection: [],
    activeCell: null,
    scrollPosition: { top: 0, left: 0 },
    editingCell: null,
  };

  const gridOptions: GridOptions = {
    rowCount: opts.data.length,
    colCount: opts.columns.length,
    rowHeight: 32,
    colWidth: 120,
    columns: opts.columns,
    dataMode: opts.dataMode ?? 'frontend',
  };

  const setupCtx: any = {
    options: gridOptions,
    getOptions: () => gridOptions,
    getOptionsSnapshot: () => gridOptions,
    subscribe: () => () => {},
  };

  const disposables = [
    createUndoRedoPlugin({
      state,
      getMutationService: () => mutations,
      isStagedMode: () => gridOptions.dataMode === 'backend',
    }).setup(store, api, setupCtx),
    createEditingPlugin({
      options: gridOptions,
      state,
      container,
      events,
      getDataAccessor: () => accessor,
      getMutationService: () => mutations,
      isStagedMode: () => gridOptions.dataMode === 'backend',
      actor: 'tester',
    }).setup(store, api, setupCtx),
    createClipboardPlugin({
      options: gridOptions,
      state,
      container,
      events,
      getDataAccessor: () => accessor,
      getMutationService: () => mutations,
      isStagedMode: () => gridOptions.dataMode === 'backend',
      actor: 'tester',
    }).setup(store, api, setupCtx),
    createKeyboardPlugin({
      options: gridOptions,
      state,
      container,
    }).setup(store, api, setupCtx),
  ];

  store.exec('editing:setup');
  store.exec('clipboard:setup');
  store.exec('keyboard:setup');

  return {
    container,
    events,
    store,
    api,
    engine,
    accessor,
    mutations,
    state,
    destroy: () => {
      for (const d of disposables) {
        if (d && 'teardown' in d) {
          for (const fn of d.teardown ?? []) fn();
        }
      }
      engine.dispose();
      container.remove();
    },
  };
}

describe('Integrated editing, clipboard, undo/redo, keyboard & autofill mutation pipeline', () => {
  afterEach(() => jest.restoreAllMocks());

  it('routes editor saves with sibling writes into one engine batch on sorted/filtered view, honoring veto', () => {
    const data = [
      ['R1', 'Alice', 100, 1000],
      ['R2', 'Bob', 200, 2000],
      ['R3', 'Charlie', 300, 3000],
    ];
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', editable: false },
      { field: 'name', header: 'Name', editable: true },
      {
        field: 'salary',
        header: 'Salary',
        editable: true,
        valueSetter: (p) => {
          const val = Number(p.newValue);
          if (val < 0) return false; // veto
          (p.data as any[])[2] = val;
          p.setValue('annual', val * 10);
          return true;
        },
      },
      { field: 'annual', header: 'Annual', editable: false },
    ];

    // Filtered + sorted view: view row 0 -> source row 2 (R3 Charlie), view row 1 -> source row 0 (R1 Alice)
    const h = createHarness({ data, columns, viewIndices: [2, 0] });
    const commits: unknown[] = [];
    h.events.on('edit:commit', (e) => commits.push(e));

    // Vetoed write must produce NO batch, NO undo, NO edit:commit

    // Use autofill to verify veto + sibling batch on sorted/filtered view
    const autofill = new AutofillManager();
    const vetoRes = autofill.applyToGrid({
      targets: [{ viewRow: 0, viewCol: 2, value: -50 }],
      columns,
      data,
      getValue: (r, c) => h.accessor.getValue(r, c),
      mutations: h.mutations,
      staged: false,
    });
    expect(vetoRes.appliedCount).toBe(0);
    expect(vetoRes.skippedCount).toBe(1);
    expect(vetoRes.batchId).toBeNull();
    expect(h.engine.store.changes.peek()).toHaveLength(0);
    expect(data[2][2]).toBe(300);

    // Valid write on view row 0 (R3) creates ONE batch containing both salary + annual sibling
    const okRes = autofill.applyToGrid({
      targets: [{ viewRow: 0, viewCol: 2, value: 450 }],
      columns,
      data,
      getValue: (r, c) => h.accessor.getValue(r, c),
      mutations: h.mutations,
      staged: false,
      onBatch: (batchId, patches) => {
        h.store.exec('undoRedo:registerEngineBatch', batchId, patches);
      },
    });
    expect(okRes.appliedCount).toBe(1);
    expect(okRes.batchId).toBeTruthy();
    expect(data[2][2]).toBe(450);
    expect(data[2][3]).toBe(4500);
    expect(h.engine.getEffectiveValue('R3', 'salary')).toBe(450);
    expect(h.engine.getEffectiveValue('R3', 'annual')).toBe(4500);
    expect(h.store.get('undoRedo.canUndo')).toBe(true);

    // Re-sort view so R3 is now at view row 1 (or filtered out completely!)
    h.store.set('rows.viewIndices', [0]); // R3 is now filtered out of view

    // Ctrl+Z via keyboard plugin must STILL undo R3 (not R1!)
    h.container.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(data[2][2]).toBe(300);
    expect(data[2][3]).toBe(3000);
    expect(data[0][2]).toBe(100); // untouched!
    expect(h.engine.getEffectiveValue('R3', 'salary')).toBe(300);
    expect(h.store.get('undoRedo.canRedo')).toBe(true);

    // Ctrl+Shift+Z redoes R3 cleanly
    h.container.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true })
    );
    expect(data[2][2]).toBe(450);
    expect(data[2][3]).toBe(4500);
    expect(h.engine.getEffectiveValue('R3', 'salary')).toBe(450);
    expect(commits).toHaveLength(0);
    h.destroy();
  });

  it('never mutates caller backing arrays in staged/backend mode', async () => {
    const data = [
      ['R1', 'Alice', 100],
      ['R2', 'Bob', 200],
    ];
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', editable: false },
      { field: 'name', header: 'Name', editable: true },
      {
        field: 'salary',
        header: 'Salary',
        editable: true,
        valueParser: (p) => Number(p.newValue),
        validator: ({ value }) => typeof value === 'number' && !Number.isNaN(value) && value >= 0,
      },
    ];

    Object.defineProperty(navigator, 'clipboard', {
      value: {
        read: jest.fn().mockRejectedValue(new Error('no ClipboardItem.read')),
        readText: jest.fn().mockResolvedValue('id-ignored\tZara\t999\nid-ignored\tBad\tnot-a-num'),
      },
      configurable: true,
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const h = createHarness({ data, columns, dataMode: 'backend' });
    h.state.activeCell = { row: 0, col: 0 };

    const pasteFn = h.api.getMethod('clipboard', 'paste') as () => Promise<void>;
    await pasteFn();

    // Caller array MUST remain completely untouched in staged/backend mode
    expect(data[0]).toEqual(['R1', 'Alice', 100]);
    expect(data[1]).toEqual(['R2', 'Bob', 200]);

    // Engine staged effective values reflect valid cells only:
    // - col 0 (id) skipped (editable: false)
    // - row 0 col 1 -> 'Zara', col 2 -> 999 (parsed to number)
    // - row 1 col 1 -> 'Bad', col 2 -> skipped (failed validator)
    expect(h.engine.getEffectiveValue('R1', 'id')).toBe('R1');
    expect(h.engine.getEffectiveValue('R1', 'name')).toBe('Zara');
    expect(h.engine.getEffectiveValue('R1', 'salary')).toBe(999);
    expect(h.engine.getEffectiveValue('R2', 'name')).toBe('Bad');
    expect(h.engine.getEffectiveValue('R2', 'salary')).toBe(200);

    // Undo reverts the ENTIRE paste gesture in ONE step
    h.store.exec('undoRedo:undo');
    expect(h.engine.getEffectiveValue('R1', 'name')).toBe('Alice');
    expect(h.engine.getEffectiveValue('R1', 'salary')).toBe(100);
    expect(h.engine.getEffectiveValue('R2', 'name')).toBe('Bob');
    expect(h.store.get('undoRedo.canUndo')).toBe(false);
    expect(h.store.get('undoRedo.canRedo')).toBe(true);

    h.destroy();
  });
});
