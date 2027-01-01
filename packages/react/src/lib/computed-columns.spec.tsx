import { createRef } from 'react';
import { render } from '@testing-library/react';
import type { ColumnDef, Zengrid } from '@zengrid/core';
import { ZenGrid } from './ZenGrid';

afterEach(() => {
  jest.restoreAllMocks();
});

it('rebinds columns while the grid is hidden without a viewport error', () => {
  // jsdom's default 0 × 0 layout simulates a mounted grid in a hidden tab.
  const ref = createRef<Zengrid | null>();
  const data = [['A', 10]];
  const columns = [
    { field: 'id', header: 'ID' },
    { field: 'amount', header: 'Amount' },
  ];
  const errors = jest.spyOn(console, 'error');
  const { rerender } = render(<ZenGrid ref={ref} columns={columns} data={data} />);
  const reordered = [
    { ...columns[1], sourceIndex: 1 },
    { ...columns[0], sourceIndex: 0 },
  ];
  rerender(<ZenGrid ref={ref} columns={reordered} data={data} />);
  expect(errors).not.toHaveBeenCalled();
  expect(ref.current!.rows.getDisplayedRow(0)).toEqual([10, 'A']);
});

it('keeps Quick Filter aligned with derived values across drafts and React input changes', () => {
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
  jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
  const columns: ColumnDef[] = [
    { field: 'id', header: 'ID', sourceIndex: 1 },
    {
      field: 'double',
      header: 'Double',
      sourceIndex: null,
      valueGetter: ({ getValue }) => 2 * Number(getValue('amount')),
    },
    { field: 'amount', header: 'Amount', sourceIndex: 0 },
  ];
  const ref = createRef<Zengrid | null>();
  const data = [
    [10, 'A'],
    [20, 'B'],
  ];
  const { container, rerender } = render(<ZenGrid ref={ref} columns={columns} data={data} />);
  const grid = ref.current!;
  expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 20, 10]);
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  grid.filter.setQuick('198', [1]);
  expect(grid.rows.getDisplayedRowCount()).toBe(0);
  grid.mutations.proposeCell(
    { sourceRow: 0, col: 2, value: 99 },
    { origin: 'human', actor: 'test', autoAccept: true }
  );
  expect(grid.rows.getDisplayedRowData(0)).toEqual({ id: 'A', double: 198, amount: 99 });
  expect(data[0]).toEqual([10, 'A']);
  grid.mutations.undo();
  expect(grid.rows.getDisplayedRowCount()).toBe(0);

  const rebound = [
    { ...columns[0], sourceIndex: 0 },
    columns[1],
    { ...columns[2], sourceIndex: 1 },
  ];
  rerender(
    <ZenGrid
      ref={ref}
      columns={rebound}
      data={[
        ['C', 99],
        ['D', 40],
      ]}
    />
  );
  expect(ref.current).toBe(grid);
  expect(grid.rows.getDisplayedRowCount()).toBe(1);
  expect(grid.rows.getDisplayedRow(0)).toEqual(['C', 198, 99]);
  expect(container.querySelector('.zg-cell[data-row="0"][data-col="1"]')?.textContent).toBe('198');
});
