import type { ColumnDef } from '../../types';
import { Zengrid } from '../grid-core';

describe('calculated columns in positional rows', () => {
  let host: HTMLElement;
  let grid: Zengrid;

  beforeEach(() => {
    host = document.createElement('div');
    Object.defineProperties(host, {
      clientWidth: { value: 600 },
      clientHeight: { value: 400 },
    });
    document.body.appendChild(host);
  });

  afterEach(() => {
    grid?.destroy();
    host.remove();
  });

  function load(
    rows: unknown[][],
    valueGetter: ColumnDef['valueGetter'] = ({ getValue }) => 2 * Number(getValue('amount'))
  ): void {
    const columns: ColumnDef[] = [
      { field: 'id', header: 'ID', width: 100 },
      { field: 'double', header: 'Double', width: 120, valueGetter },
      { field: 'amount', header: 'Amount', width: 120 },
    ];
    grid = new Zengrid(host, {
      columns,
      colCount: columns.length,
      rowCount: 0,
      rowHeight: 30,
      colWidth: 120,
      getRowId: (row) => String((row as unknown[])[0]),
    });
    grid.setData(rows);
  }

  it('reads the stored field and computed value without a placeholder in setData', () => {
    const rows = [['A', 100]];
    load(rows);
    expect(grid.rows.getDisplayedRowData(0)).toEqual({ id: 'A', double: 200, amount: 100 });
    expect(grid.rows.getDisplayedValue(0, 1)).toBe(200);
    expect(grid.rows.getDisplayedValue(0, 2)).toBe(100);
    expect(rows).toEqual([['A', 100]]);
  });

  it.each([
    { field: 'double', column: 1, minimum: 400 },
    { field: 'amount', column: 2, minimum: 200 },
  ])('sorts and filters $field by logical column index', ({ column, minimum }) => {
    load([
      ['A', 100],
      ['B', 200],
      ['C', 300],
    ]);
    grid.sort.apply([{ column, direction: 'desc' }]);
    grid.filter.set(column, 'greaterThanOrEqual', minimum);
    expect(grid.rows.getDisplayedRowCount()).toBe(2);
    expect(grid.rows.toSourceIndex(0)).toBe(2);
    expect(grid.rows.toSourceIndex(1)).toBe(1);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['C', 600, 300]);
    expect(grid.rows.getDisplayedRowData(1)).toEqual({ id: 'B', double: 400, amount: 200 });
  });

  it('keeps a hidden dependency readable after reordering visible columns', () => {
    load([
      ['A', 100],
      ['B', 200],
      ['C', 300],
    ]);
    grid.sort.apply([{ column: 0, direction: 'desc' }]);
    grid.filter.set(0, 'notEquals', 'B');
    const [id, double, amount] = grid.columns.getState();
    grid.columns.applyState([
      { ...id, order: 2 },
      { ...double, order: 1 },
      { ...amount, order: 0, visible: false },
    ]);
    expect(grid.rows.getDisplayedRowCount()).toBe(2);
    expect(grid.rows.getDisplayedValue(0, 0)).toBe(600);
    expect(grid.rows.getDisplayedRowData(0)).toEqual({ double: 600, id: 'C' });
    expect(grid.rows.getDisplayedRow(1)).toEqual([200, 'A']);
    expect(host.querySelector('.zg-cell[data-row="0"][data-col="0"]')?.textContent).toBe('600');
  });

  it('preserves positional slots when a getter has a stored value of its own', () => {
    const rows = [['A', 15, 100]];
    load(rows, ({ data }) => 2 * Number((data as unknown[])[1]));
    expect(grid.rows.getSourceValue(0, 1)).toBe(15);
    expect(host.querySelector('.zg-cell[data-row="0"][data-col="1"]')?.textContent).toBe('30');
    expect(grid.rows.getDisplayedRowData(0)).toEqual({ id: 'A', double: 30, amount: 100 });
    expect(rows).toEqual([['A', 15, 100]]);
  });

  it('rebinds physical slots when replacing compact rows with full rows and back', () => {
    load([['A', 100]]);
    grid.setData([['A', 16, 45]]);
    expect(grid.rows.getSourceValue(0, 1)).toBe(16);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 90, 45]);
    grid.setData([]);
    expect(grid.rows.getDisplayedRowCount()).toBe(0);
    grid.setData([['A', 12]]);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 24, 12]);
  });

  it('avoids refreshing stale cell indices when widths and visibility change together', () => {
    load([['A', 100]]);
    const [id, double, amount] = grid.columns.getState();
    const errors = jest.spyOn(console, 'error');
    try {
      grid.columns.applyState([
        { ...id, width: 180 },
        { ...double, order: 2 },
        { ...amount, order: 1, visible: false },
      ]);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
  });

  it('matches a seeded row oracle for every column order and nonempty visibility mask', () => {
    let seed = 1321;
    const rows = Array.from({ length: 64 }, (_, i): [string, number] => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return [`row-${i}`, (seed % 201) - 100];
    });
    // A negative amount must sort by magnitude for this computed expression.
    const expected = rows
      .map(([id, amount], source) => ({ source, values: [id, 2 * Math.abs(amount), amount] }))
      .filter(({ values }) => Number(values[1]) >= 120)
      .sort((a, b) => Number(b.values[1]) - Number(a.values[1]));
    load(rows, ({ getValue }) => 2 * Math.abs(Number(getValue('amount'))));
    grid.sort.apply([{ column: 1, direction: 'desc' }]);
    grid.filter.set(1, 'greaterThanOrEqual', 120);
    expect(grid.rows.getDisplayedRowCount()).toBe(expected.length);

    const initial = grid.columns.getState();
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (const order of orders) {
      for (let mask = 1; mask < 8; mask++) {
        const visible = order.filter((index) => mask & (1 << index));
        grid.columns.applyState(
          initial.map((column, index) => ({
            ...column,
            order: order.indexOf(index),
            visible: visible.includes(index),
          })),
          { applyWidth: false }
        );
        const actual: unknown[][] = [];
        grid.rows.forEachDisplayedRow((values, _view, source) => actual.push([source, ...values]));
        expect(actual).toEqual(
          expected.map(({ source, values }) => [source, ...visible.map((i) => values[i])])
        );
      }
    }
  });
});
