import { Zengrid, type ColumnDef } from '../../index';

const meta = { actor: 'test', origin: 'human' } as const;
const id: ColumnDef = { field: 'id', header: 'ID', sourceIndex: 0 };
const amt: ColumnDef = { field: 'amt', header: 'Amount', sourceIndex: 1 };
const double: ColumnDef = {
  field: 'double',
  header: 'Double',
  sourceIndex: null,
  valueGetter: ({ getValue }) => Number(getValue('amt')) * 2,
};
const columns = [id, double, amt];
const options = { rowCount: 2, colCount: 3, rowHeight: 30, colWidth: 120 };
let grid: Zengrid;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement('div');
  Object.defineProperties(host, { clientWidth: { value: 640 }, clientHeight: { value: 320 } });
  document.body.appendChild(host);
});
afterEach(() => {
  grid.destroy();
  host.remove();
  jest.restoreAllMocks();
});

it.each(['auto', 'backend'] as const)(
  'resolves remote slots and computed columns in %s mode',
  async (dataMode) => {
    grid = new Zengrid(host, {
      ...options,
      columns,
      dataMode,
      onDataRequest: async () => ({
        data: [
          ['A', 12],
          ['B', 20],
        ],
        totalRows: 2,
        startRow: 0,
        endRow: 2,
      }),
    });
    grid.render();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(grid.engine.dataPlane.getRowAt(0)).toEqual({ id: 'A', amt: 12 });
    expect(grid.rows.getSourceRow(0)).toEqual(['A', 24, 12]);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 24, 12]);
    if (dataMode === 'auto') {
      grid.sort.apply([{ column: 1, direction: 'desc' }]);
      grid.filter.setQuick('40', [1]);
      expect(grid.rows.getDisplayedRow(0)).toEqual(['B', 40, 20]);
    }
  }
);

it('reads a backend view by absolute row without allocating a dense index', async () => {
  grid = new Zengrid(host, {
    ...options,
    columns: [id, amt],
    colCount: 2,
    dataMode: 'backend',
    onDataRequest: async () => ({
      data: [
        ['A', 12],
        ['B', 20],
      ],
      totalRows: 1000000,
      startRow: 0,
      endRow: 2,
    }),
  });
  grid.render();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 12]);
  expect(grid.rows.getDisplayedRowCount()).toBe(1000000);
  expect(grid.rows.toDisplayedIndex(1)).toBe(1);
  expect(grid.getStore().get('rows.indices')).toHaveLength(0);
});

it('rebinds only materialized array rows, retaining row identity, versions and drafts', () => {
  const name = { field: 'name', header: 'Name', sourceIndex: 1 };
  grid = new Zengrid(host, {
    ...options,
    columns: [id, name, { ...amt, sourceIndex: 2 }],
    getRowId: (r) => (r as string[])[0],
    getRowVersion: () => 42,
  });
  grid.setData([
    ['A', 'foo', 20, 90],
    ['B', 'other', 50, 60],
  ]);
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'B');
  grid.mutations.proposeCell({ sourceRow: 0, field: 'name', value: 'bar' }, meta);
  grid.updateOptions({ columns: [id, name, { ...amt, sourceIndex: 3 }] });
  expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 'bar', 90]);
  expect(grid.mutations.getEffectiveValue('A', 'amt')).toBe(90);
  expect(grid.engine.dataPlane.getVersion('A')).toBe(42);
  expect(grid.engine.dataPlane.getStats().indexedRows).toBe(1);
  grid.mutations.proposeCell({ sourceRow: 0, field: 'amt', value: 30 }, meta);
  expect(
    grid.mutations
      .getHistory()
      .flatMap((r) => r.entries)
      .find((e) => e.field === 'amt')?.previousValue
  ).toBe(90);
});

it('bounds sparse lookup work by mapped fields when writing and materializing', () => {
  const data = [['A'], ['B']];
  grid = new Zengrid(host, {
    ...options,
    colCount: 2,
    columns: [id, { ...amt, sourceIndex: 250000 }],
  });
  grid.setData(data);
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'A');
  const bindings = grid.mutations.coords.columnBindings!;
  let calls = 0;
  const resolve = bindings.column.bind(bindings);
  bindings.column = (slot) => {
    calls++;
    return resolve(slot);
  };
  grid.autofill.applyToGrid({ targets: [{ viewRow: 0, viewCol: 1, value: 'new' }] });
  expect(data[1][250000]).toBe('new');
  expect(calls).toBeLessThan(10);
  grid.undoRedo.undo();
  expect(data[1][250000]).toBeUndefined();
  grid.undoRedo.redo();
  expect(data[1][250000]).toBe('new');
});

it('installs the first column model and header on a rendered positional grid', () => {
  grid = new Zengrid(host, { ...options, colCount: 2, columns: [] });
  grid.setData([
    ['A', 22],
    ['B', 12],
  ]);
  grid.updateOptions({ columns });
  expect(grid.columns.getState()).toHaveLength(3);
  expect(host.querySelectorAll('.zg-header-cells [data-column-id]')).toHaveLength(3);
  expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 44, 22]);
  grid.columns.resize(1, 170);
  expect(grid.columns.getModel()?.getColumnByField('double')?.actualWidth).toBe(170);
  grid.updateOptions({ columns: [id, amt] });
  expect(host.querySelectorAll('.zg-header-cells [data-column-id]')).toHaveLength(2);
});

it('keeps derived and engine values aligned across 64 seeded field rebindings', () => {
  const data = Array.from({ length: 12 }, (_, i) => [String(i), i + 1, 10 - i, -i, 3 * i]);
  const tag = { field: 'tag', header: 'Tag', sourceIndex: 4 };
  grid = new Zengrid(host, {
    ...options,
    colCount: 4,
    columns: [...columns, tag],
    getRowId: (r) => (r as string[])[0],
  });
  grid.setData(data);
  grid.sort.apply([{ column: 1, direction: 'desc' }]);
  grid.filter.set(2, 'greaterThan', -3);
  grid.mutations.propose(
    data.map((_, i) => ({ sourceRow: i, field: 'tag', value: i + 100 })),
    meta
  );
  let seed = 143;
  for (let step = 0; step < 64; step++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const slot = 1 + (seed % 3);
    grid.updateOptions({ columns: [id, double, { ...amt, sourceIndex: slot }, tag] });
    const expected = data
      .map((row, source) => ({ source, v: Number(row[slot]) }))
      .filter((r) => r.v > -3)
      .sort((a, b) => b.v - a.v);
    expect(grid.rows.getDisplayedRowCount()).toBe(expected.length);
    expected.forEach(({ v, source }, index) => {
      expect(grid.rows.getDisplayedRow(index)).toEqual([String(source), 2 * v, v, source + 100]);
      expect(grid.mutations.getEffectiveValue(String(source), 'amt')).toEqual(v);
    });
  }
});

it.each(['auto', 'backend'] as const)(
  'rebinds loaded positional rows in %s mode',
  async (dataMode) => {
    grid = new Zengrid(host, {
      ...options,
      columns,
      dataMode,
      onDataRequest: async () => ({
        data: [
          ['A', 12, 51],
          ['B', 20, 99],
        ],
        totalRows: 2,
        startRow: 0,
        endRow: 2,
      }),
    });
    grid.render();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (dataMode === 'auto') {
      grid.sort.apply([{ column: 1, direction: 'desc' }]);
      grid.filter.set(0, 'notEquals', 'A');
    }
    grid.updateOptions({ columns: [id, double, { ...amt, sourceIndex: 2 }] });
    expect(grid.rows.getSourceRow(0)).toEqual(['A', 102, 51]);
    expect(grid.mutations.getEffectiveValue('B', 'amt')).toBe(99);
    grid.updateOptions({ columns });
    expect(grid.rows.getSourceRow(1)).toEqual(['B', 40, 20]);
  }
);
