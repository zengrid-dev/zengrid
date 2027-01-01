import './setup';
import { act, fireEvent, render } from '@testing-library/react';
import { createContext, useContext, createRef } from 'react';
import { ZenGrid, Zengrid, type GridPlugin } from '../src/index';
import { mount, rows, columns, sorted } from './shared';

it('keeps React context for recycled cells, headers and editors', () => {
  const Context = createContext('missing');
  const ref = createRef<Zengrid>();
  const result = render(
    <Context.Provider value="USD">
      <ZenGrid
        ref={ref}
        data={rows()}
        columns={columns}
        components={{
          note: {
            cell: ({ value }) => (
              <strong>
                {useContext(Context)} {String(value)}
              </strong>
            ),
            header: ({ column }) => (
              <em>
                {useContext(Context)} {column.field}
              </em>
            ),
            editor: ({ value, onChange }) => (
              <input
                aria-label={useContext(Context)}
                value={String(value)}
                onChange={(event) => onChange(event.target.value)}
              />
            ),
          },
        }}
      />
    </Context.Provider>
  );
  expect(result.getByText('USD note')).toBeTruthy();
  expect(result.getByText('USD aa')).toBeTruthy();
  const grid = ref.current!;
  act(() => {
    sorted(grid);
    grid.refresh();
  });
  expect(result.queryByText('USD aa')).toBeNull();
  expect(
    result.container.querySelector('.zg-cell[data-row="0"][data-col="1"] strong')?.textContent
  ).toBe('USD cc');
  act(() => grid.editing.startEdit({ row: 0, col: 1 }));
  expect(document.activeElement).toBe(result.getByLabelText('USD'));
  fireEvent.change(result.getByLabelText('USD'), { target: { value: 'new' } });
  act(() => grid.editing.commitEdit());
  expect(grid.getData(2, 1)).toBe('new');
  expect(result.queryByLabelText('USD')).toBeNull();
  result.unmount();
});

it('applies and clears source selection and sort models without recreating the grid', () => {
  const { grid, cell, update, ref } = mount({
    sortState: [{ column: 0, direction: 'desc' }],
    selection: [{ startRow: 2, endRow: 2, startCol: 0, endCol: 1 }],
  });
  expect(cell()?.textContent).toBe('C');
  expect(grid.selection.isSelected(2, 1)).toBe(true);
  update({
    selection: [],
    sortState: [],
    filterState: [{ column: 0, conditions: [{ operator: 'equals', value: 'B' }], logic: 'AND' }],
  });
  expect(grid.rows.getDisplayedRowCount()).toBe(1);
  expect(grid.rows.toSourceIndex(0)).toBe(1);
  expect(grid.selection.isSelected(2, 1)).toBe(false);
  expect(ref.current).toBe(grid);
});

it('detaches replaced extensions before grid destruction', () => {
  const calls: string[] = [];
  const { update, unmount } = mount({
    extensions: [
      () => () => {
        calls.push('a');
      },
    ],
    onDestroy: () => calls.push('destroy'),
  });
  update({
    extensions: [
      () => () => {
        calls.push('b');
      },
    ],
  });
  expect(calls).toEqual(['a']);
  unmount();
  expect(calls).toEqual(['a', 'b', 'destroy']);
});

it('preserves undo and a stable ref when an inline plugin is replaced', () => {
  const plugin = (): GridPlugin => ({
    name: 'user-test',
    phase: 390,
    setup(store, api) {
      store.extend('user-test.data', 1, 'user-test');
      api.register('user-test', { read: () => store.get('user-test.data') });
    },
  });
  const { grid, ref, update } = mount({ plugins: [plugin()] });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.editing.commitEdit();
  update({ plugins: [plugin()] });
  expect(ref.current === grid).toBe(true);
  expect(grid.getGridApi().getMethod('user-test', 'read')?.()).toBe(1);
  expect(grid.getData(2, 1)).toBe('new');
  expect(grid.undoRedo.canUndo()).toBe(true);
  grid.undoRedo.undo();
  expect(grid.getData(2, 1)).toBe('cc');
});

it('preserves parent ownership of rows returned from infinite loading', async () => {
  const extra = [['D', 'dd']];
  const { grid } = mount({
    infiniteScrolling: { enabled: true },
    onLoadMoreRows: async () => extra,
  });
  await act(async () => {
    grid.getGridApi().fireEvent('scroll', {
      visibleRange: { startRow: 0, endRow: 3, startCol: 0, endCol: 2 },
      scrollTop: 1,
      scrollLeft: 0,
    });
  });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'edited');
  grid.editing.commitEdit();
  expect(grid.getData(3, 1)).toBe('edited');
  expect(extra[0][1]).toBe('dd');
});

it('restores a controlled selection if the parent declines a change', () => {
  const change = jest.fn();
  const { grid, cell } = mount({ selection: [], onSelectionChange: change });
  fireEvent.click(cell(1, 0)!);
  expect(change).toHaveBeenCalledTimes(1);
  expect(grid.selection.getRanges()).toEqual([]);
});

it('applies new editing gesture options on the same grid', () => {
  const { grid, update, cell } = mount();
  sorted(grid);
  update({ editing: { singleClick: true } });
  fireEvent.click(cell(0, 1)!);
  expect(grid.editing.isEditing()).toBe(true);
});

it('can resolve the source row while the automatic rendering effect is running', async () => {
  const errors = jest.spyOn(console, 'error');
  const { grid, container } = mount({
    components: {
      note: { cell: ({ sourceRow, value }) => <span data-id={sourceRow}>{value}</span> },
    },
  });
  await act(async () => {
    sorted(grid);
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
  expect(errors).not.toHaveBeenCalled();
  expect(container.querySelector('.zg-cell[data-row="0"] [data-id="2"]')?.textContent).toBe('cc');
});
