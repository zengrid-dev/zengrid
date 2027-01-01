import { Zengrid, TextEditor, type ColumnDef, type GridOptions } from '../../index';
import type { RowsApi, AutofillApi } from '../../index';

function createContainer(): HTMLElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: 400, configurable: true });
  document.body.appendChild(container);
  return container;
}

function createRealGrid(opts: {
  columns: ColumnDef[];
  data: any[][];
  dataMode?: 'frontend' | 'backend';
  getRowId?: (row: any, idx: number) => string | number;
  autoRender?: boolean;
}) {
  const container = createContainer();
  const gridOptions: GridOptions = {
    rowCount: opts.data.length,
    colCount: opts.columns.length,
    rowHeight: 32,
    colWidth: 120,
    columns: opts.columns,
    dataMode: opts.dataMode ?? 'frontend',
    getRowId: opts.getRowId ?? ((row: any, idx: number) => (Array.isArray(row) ? row[0] : idx)),
    autoRender: opts.autoRender ?? true,
  };
  const grid = new Zengrid(container, gridOptions);
  grid.setData(opts.data);
  return {
    grid,
    container,
    destroy: () => {
      grid.destroy();
      container.remove();
    },
  };
}

describe('Real Zengrid mutation pipeline integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('exports RowsApi and AutofillApi types from the public core barrel', () => {
    const container = createContainer();
    const grid = new Zengrid(container, {
      rowCount: 1,
      colCount: 2,
      rowHeight: 32,
      colWidth: 120,
      columns: [
        { field: 'id', header: 'ID', editable: false },
        { field: 'name', header: 'Name', editable: true },
      ],
    });
    const rows: RowsApi = grid.rows;
    const autofill: AutofillApi = grid.autofill;
    expect(rows).toBeDefined();
    expect(typeof autofill.applyToGrid).toBe('function');
    expect(typeof autofill.fillRange).toBe('function');
    grid.destroy();
    container.remove();
  });

  it('routes live grid cell edit through grid.mutations with history queries, siblings, and veto', () => {
    const data = [
      ['R1', 'Alice', 100, 1000],
      ['R2', 'Bob', 200, 2000],
    ];
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', editable: false },
      { field: 'name', header: 'Name', editable: true, editor: TextEditor },
      {
        field: 'salary',
        header: 'Salary',
        editable: true,
        editor: TextEditor,
        valueSetter: (p) => {
          const val = Number(p.newValue);
          if (Number.isNaN(val) || val < 0) return false;
          (p.data as any[])[2] = val;
          p.setValue('annual', val * 10);
          return true;
        },
      },
      { field: 'annual', header: 'Annual', editable: false },
    ];

    const h = createRealGrid({ columns, data, dataMode: 'frontend' });
    const commits: unknown[] = [];
    const undoEvents: unknown[] = [];
    h.grid.on('edit:commit', (e) => commits.push(e));
    h.grid.undoRedo.onChange((e) => undoEvents.push(e));

    // Vetoed edit produces no mutation, no history entry, no undo, no edit:commit
    h.grid.editing.startEdit({ row: 0, col: 2 }, '-50');
    h.grid.editing.commitEdit();
    expect(h.grid.mutations.canUndo()).toBe(false);
    expect(h.grid.mutations.getHistory()).toHaveLength(0);
    expect(h.grid.undoRedo.canUndo()).toBe(false);
    expect(commits).toHaveLength(0);
    expect(data[0][2]).toBe(100);

    // Valid edit creates ONE engine batch with salary + annual sibling
    h.grid.editing.startEdit({ row: 0, col: 2 }, '450');
    h.grid.editing.commitEdit();
    expect(h.grid.mutations.canUndo()).toBe(true);
    expect(h.grid.undoRedo.canUndo()).toBe(true);
    const history = h.grid.mutations.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0].origin).toBe('human');
    expect(h.grid.mutations.getBatchRecord(history[0].batchId)).toBe(history[0]);
    expect(h.grid.engine.getEffectiveValue('R1', 'salary')).toBe(450);
    expect(h.grid.engine.getEffectiveValue('R1', 'annual')).toBe(4500);
    expect(data[0][2]).toBe(450);
    expect(data[0][3]).toBe(4500);
    expect(undoEvents.length).toBeGreaterThan(0);

    // Undo reverts both salary & annual in legacy array and engine
    h.grid.undoRedo.undo();
    expect(data[0][2]).toBe(100);
    expect(data[0][3]).toBe(1000);
    expect(h.grid.engine.getEffectiveValue('R1', 'salary')).toBe(100);
    expect(h.grid.engine.getEffectiveValue('R1', 'annual')).toBe(1000);
    expect(h.grid.mutations.canRedo()).toBe(true);
    expect(h.grid.undoRedo.canRedo()).toBe(true);

    // Redo reapplies both
    h.grid.undoRedo.redo();
    expect(data[0][2]).toBe(450);
    expect(data[0][3]).toBe(4500);
    expect(h.grid.engine.getEffectiveValue('R1', 'salary')).toBe(450);
    expect(h.grid.engine.getEffectiveValue('R1', 'annual')).toBe(4500);

    h.destroy();
  });

  it('tracks undo/redo by stable rowId across sort and filter changes', () => {
    const data = [
      ['R1', 'Alice', 100],
      ['R2', 'Bob', 300],
      ['R3', 'Charlie', 200],
    ];
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', editable: false },
      { field: 'name', header: 'Name', editable: true, editor: TextEditor },
      { field: 'score', header: 'Score', editable: true, editor: TextEditor, valueParser: (p) => Number(p.newValue) },
    ];

    const h = createRealGrid({ columns, data, dataMode: 'frontend' });

    // Sort descending by score: view 0 = R2 (300), view 1 = R3 (200), view 2 = R1 (100)
    h.grid.sort.setState([{ column: 2, direction: 'desc' }]);
    expect(h.grid.rows.toSourceIndex(0)).toBe(1); // R2

    // Edit view row 0 (R2's name -> 'Bobby')
    h.grid.editing.startEdit({ row: 0, col: 1 }, 'Bobby');
    h.grid.editing.commitEdit();
    expect(data[1][1]).toBe('Bobby');
    expect(h.grid.engine.getEffectiveValue('R2', 'name')).toBe('Bobby');

    // Now re-sort ascending and filter out R2
    h.grid.sort.setState([{ column: 2, direction: 'asc' }]);
    h.grid.filter.set(0, 'notEquals', 'R2');
    expect(h.grid.rows.toDisplayedIndex(1)).toBe(-1); // R2 truly filtered out!

    // Undo MUST revert R2 (source row 1), NOT R1 (source row 0)
    h.grid.undoRedo.undo();
    expect(data[1][1]).toBe('Bob');
    expect(data[0][1]).toBe('Alice');
    expect(h.grid.engine.getEffectiveValue('R2', 'name')).toBe('Bob');

    // Redo reapplies to R2
    h.grid.undoRedo.redo();
    expect(data[1][1]).toBe('Bobby');
    expect(h.grid.engine.getEffectiveValue('R2', 'name')).toBe('Bobby');

    h.destroy();
  });

  it('routes clipboard paste/cut through real Zengrid without mutating caller array in staged mode', async () => {
    const data = [
      ['R1', 'Alice', 100],
      ['R2', 'Bob', 200],
    ];
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', editable: false },
      { field: 'name', header: 'Name', editable: true, editor: TextEditor },
      {
        field: 'salary',
        header: 'Salary',
        editable: true,
        editor: TextEditor,
        valueParser: (p) => Number(p.newValue),
        validator: ({ value }) => typeof value === 'number' && !Number.isNaN(value) && value >= 0,
      },
    ];

    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText,
        read: jest.fn().mockRejectedValue(new Error('no ClipboardItem.read')),
        readText: jest.fn().mockResolvedValue('ignored\tZara\t999\nignored\tBad\tnot-a-num'),
      },
      configurable: true,
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const h = createRealGrid({ columns, data, dataMode: 'backend' });
    h.grid.selection.setActive({ row: 0, col: 0 });

    const paste = h.grid.getGridApi().getMethod('clipboard', 'paste') as () => Promise<void>;
    await paste();

    // Caller array MUST remain completely untouched in staged/backend mode
    expect(data[0]).toEqual(['R1', 'Alice', 100]);
    expect(data[1]).toEqual(['R2', 'Bob', 200]);

    // Engine reflects valid cells only in a single 'paste' batch
    expect(h.grid.mutations.getEffectiveCellValue(0, 0)).toBe('R1');
    expect(h.grid.engine.getEffectiveValue('R1', 'name')).toBe('Zara');
    expect(h.grid.engine.getEffectiveValue('R1', 'salary')).toBe(999);
    expect(h.grid.engine.getEffectiveValue('R2', 'name')).toBe('Bad');
    expect(h.grid.mutations.getEffectiveCellValue(1, 2)).toBe(200);
    expect(h.grid.getData(0, 1)).toBe('Zara');
    expect(h.grid.getData(0, 2)).toBe(999);
    const history = h.grid.mutations.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0].origin).toBe('paste');

    // Undo reverts entire paste batch while leaving caller array untouched
    h.grid.undoRedo.undo();
    expect(h.grid.getData(0, 1)).toBe('Alice');
    expect(h.grid.getData(0, 2)).toBe(100);
    expect(h.grid.getData(1, 1)).toBe('Bob');
    expect(data[0]).toEqual(['R1', 'Alice', 100]);

    // Cut clears staged cell without mutating caller array
    h.grid.selection.selectCell(0, 1);
    const cut = h.grid.getGridApi().getMethod('clipboard', 'cut') as () => Promise<void>;
    await cut();
    expect(writeText).toHaveBeenCalled();
    expect(data[0][1]).toBe('Alice');
    expect(h.grid.engine.getEffectiveValue('R1', 'name')).toBeNull();

    h.destroy();
  });

  it('integrates grid.autofill with staged immutability, validators, and undo/redo', () => {
    const data = [
      ['R1', 'Item 1', 10],
      ['R2', 'Item 2', 20],
      ['R3', 'Item 3', 30],
    ];
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', editable: false },
      { field: 'label', header: 'Label', editable: true },
      {
        field: 'amount',
        header: 'Amount',
        editable: true,
        validator: ({ value }) => typeof value === 'number' && value >= 0,
      },
    ];

    const staged = createRealGrid({ columns, data, dataMode: 'backend' });
    const res = staged.grid.autofill.applyToGrid({
      targets: [
        { viewRow: 0, viewCol: 2, value: -1 }, // rejected by validator
        { viewRow: 1, viewCol: 2, value: 200 },
        { viewRow: 2, viewCol: 2, value: 300 },
      ],
    });

    expect(res.skippedCount).toBe(1);
    expect(res.appliedCount).toBe(2);
    expect(res.batchId).toBeTruthy();

    // Backing array untouched in staged mode
    expect(data[1][2]).toBe(20);
    expect(data[2][2]).toBe(30);

    // Engine updated with origin: 'autofill'
    expect(staged.grid.getData(0, 2)).toBe(10);
    expect(staged.grid.engine.getEffectiveValue('R2', 'amount')).toBe(200);
    expect(staged.grid.engine.getEffectiveValue('R3', 'amount')).toBe(300);
    expect(staged.grid.mutations.getBatchRecord(res.batchId!)?.origin).toBe('autofill');
    expect(staged.grid.undoRedo.canUndo()).toBe(true);

    // Undo reverts autofill batch
    staged.grid.undoRedo.undo();
    expect(staged.grid.engine.getEffectiveValue('R2', 'amount')).toBe(20);
    expect(staged.grid.engine.getEffectiveValue('R3', 'amount')).toBe(30);
    staged.destroy();
  });
});
