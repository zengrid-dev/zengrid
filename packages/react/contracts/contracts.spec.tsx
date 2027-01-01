import './setup';
import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { ZenGrid, Zengrid, useGridDiff } from '../src/index';
import { mount, columns, rows, sorted } from './shared';

it.each(['click', 'doubleClick', 'contextMenu'] as const)(
  'reports source coordinates for %s',
  (type) => {
    const cb = jest.fn();
    const { grid, cell } = mount({ onCellClick: cb, onCellDoubleClick: cb, onCellContextMenu: cb });
    sorted(grid);
    expect(grid.rows.toSourceIndex(0)).toBe(2);
    fireEvent[type](cell()!);
    expect(cb.mock.calls[0][0].value).toBe('C');
    expect(cb.mock.calls[0][0].cell).toEqual({ row: 2, col: 0 });
  }
);
it('selection maps source row under sort + filter', () => {
  const { grid, cell } = mount();
  sorted(grid);
  fireEvent.click(cell()!);
  expect(grid.selection.getActive()).toEqual({ row: 2, col: 0 });
  expect(grid.selection.isSelected(2, 0)).toBe(true);
});
it('programmatic edit and undo target the sorted and filtered source row', () => {
  const commit = jest.fn();
  const { grid } = mount({ onEditCommit: commit });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'changed');
  grid.editing.commitEdit();
  expect(commit.mock.calls[0][0].cell).toEqual({ row: 2, col: 1 });
  expect(grid.getData(2, 1)).toBe('changed');
  grid.undoRedo.undo();
  expect(grid.getData(2, 1)).toBe('cc');
});
it('does not mutate the React data prop during local editing', () => {
  const { grid, props } = mount();
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'changed');
  grid.editing.commitEdit();
  expect(grid.getData(2, 1)).toBe('changed');
  expect(props.data).toEqual(rows());
});
it('vetoed write leaves no history or commit event', () => {
  const commit = jest.fn();
  const { grid } = mount({
    onEditCommit: commit,
    columns: [columns[0], { ...columns[1], valueSetter: () => false }],
  });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'changed');
  grid.editing.commitEdit();
  expect(commit).not.toHaveBeenCalled();
  expect(grid.getData(2, 1)).toBe('cc');
  expect(grid.undoRedo.canUndo()).toBe(false);
});
it('activates full-row editing when editing changes', () => {
  const { grid, update } = mount();
  update({ editing: { editType: 'fullRow' } });
  sorted(grid);
  grid.editing.startRowEdit(0, 1);
  expect(grid.editing.isEditingRow()).toBe(true);
});
it('fires cell clicks with selection disabled', () => {
  const cb = jest.fn();
  const { cell } = mount({ onCellClick: cb, enableSelection: false });
  fireEvent.click(cell()!);
  expect(cb).toHaveBeenCalled();
});
it('fires the render and data callbacks for the first local dataset', async () => {
  const renderEnd = jest.fn(),
    dataLoad = jest.fn();
  const { cell } = mount({ onRenderEnd: renderEnd, onDataLoad: dataLoad });
  await act(async () => new Promise((r) => setTimeout(r, 50)));
  expect(cell()?.textContent).toBe('A');
  expect([renderEnd.mock.calls.length, dataLoad.mock.calls.length]).toEqual([1, 1]);
});
it('reports the new schema inside onDataReplace', () => {
  const { grid, update } = mount();
  const snapshot = jest.fn();
  grid.onDataReplace((e) => snapshot(e.colCount, grid.getData(0, 0)));
  update({ columns: [{ field: 'note', header: 'Note', sourceIndex: 1 }], data: [['D', 'dd']] });
  expect(grid.getData(0, 0)).toBe('dd');
  expect(snapshot).toHaveBeenCalledWith(1, 'dd');
});
it('subscribes with a stable state setter as ref', () => {
  const data = rows();
  function Parent() {
    const [grid, setGrid] = useState<Zengrid | null>(null);
    const diff = useGridDiff(grid);
    return (
      <>
        <ZenGrid ref={setGrid} columns={columns} data={data} />
        <button
          onClick={() =>
            grid!.mutations.proposeCell(
              { sourceRow: 0, col: 1, value: 'D' },
              { actor: 'app', origin: 'human' }
            )
          }
        >
          propose
        </button>
        <output>{diff.totalCount}</output>
      </>
    );
  }
  const result = render(<Parent />);
  fireEvent.click(result.getByRole('button'));
  expect(result.container.querySelector('output')!.textContent).toBe('1');
});
it('updates the header plugin height when headerHeight changes', () => {
  const { grid, update } = mount({ headerHeight: 40 });
  update({ headerHeight: 70 });
  expect(grid.getGridApi().getMethod('header', 'getHeaderHeight')?.()).toBe(70);
});
it('honors the latest backend supplier on explicit refresh', async () => {
  const initial = jest.fn(async () => ({ data: rows(), startRow: 0, endRow: 3, totalRows: 3 }));
  const next = jest.fn(async () => ({ data: [['N', 'nn']], startRow: 0, endRow: 1, totalRows: 1 }));
  const { grid, update } = mount({ dataMode: 'backend', onDataRequest: initial });
  await act(async () => {});
  expect(initial).toHaveBeenCalled();
  update({ onDataRequest: next });
  await act(async () => {
    await grid.refreshData();
  });
  expect(next).toHaveBeenCalled();
});
it('maps 1,000 seeded Shift-click spans through a sorted and filtered grid', () => {
  let seed = 479;
  function draw(n: number) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  }
  const data = Array.from({ length: 16 }, (_, i) => [
    String.fromCharCode(65 + i),
    i % 4 === 0 ? 'hidden' : 'visible',
  ]);
  for (let i = data.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [data[i], data[j]] = [data[j], data[i]];
  }
  const { grid, cell } = mount({ data, enableMultiSelection: true });
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  grid.filter.set(1, 'equals', 'visible');
  const view = data
    .map((_, i) => i)
    .filter((i) => data[i][1] === 'visible')
    .sort((a, b) => data[b][0].localeCompare(data[a][0]));
  expect(grid.rows.getDisplayedRowCount()).toBe(view.length);
  grid.refresh();
  for (let i = 0; i < 1000; i++) {
    const a = draw(view.length),
      b = draw(view.length);
    grid.selection.clear();
    fireEvent.click(cell(a)!);
    fireEvent.click(cell(b)!, { shiftKey: true });
    const selected = data.map((_, r) => r).filter((r) => grid.selection.isSelected(r, 0));
    expect(selected).toEqual(view.slice(Math.min(a, b), Math.max(a, b) + 1).sort((x, y) => x - y));
    expect(grid.selection.getActive()?.row).toBe(view[b]);
  }
}, 40000);
it('autofill preserves React input snapshots after sorting and filtering', () => {
  const { grid, props } = mount();
  sorted(grid);
  grid.autofill.applyToGrid({ targets: [{ viewRow: 0, viewCol: 1, value: 'X' }] });
  expect(grid.getData(2, 1)).toBe('X');
  expect(props.data).toEqual(rows());
});
it('paste maps the public event to the same source row as the write', async () => {
  const cb = jest.fn();
  const { grid } = mount({ onPaste: cb });
  sorted(grid);
  const old = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const read = async () => [
    { types: ['text/plain'], getType: async () => ({ text: async () => 'replaced' }) },
  ];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read } });
  try {
    grid.selection.selectCell(2, 1);
    await grid.getGridApi().getMethod('clipboard', 'paste')?.();
    expect(grid.getData(2, 1)).toBe('replaced');
    expect(cb.mock.calls[0][0].cell).toEqual({ row: 2, col: 1 });
  } finally {
    if (old) Object.defineProperty(navigator, 'clipboard', old);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
it('handles a frozen input without a partial edit', () => {
  const data = rows();
  data.forEach((row) => Object.freeze(row));
  const commit = jest.fn();
  const { grid } = mount({ data, onEditCommit: commit });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'changed');
  let thrown = '';
  try {
    grid.editing.commitEdit();
  } catch (e) {
    thrown = String(e);
  }
  expect({
    thrown,
    raw: data[2][1],
    visible: grid.getData(2, 1),
    changes: grid.signals.changes.peek().length,
    commits: commit.mock.calls.length,
    undo: grid.undoRedo.canUndo(),
  }).toEqual({
    thrown: '',
    raw: 'cc',
    visible: 'cc',
    changes: 0,
    commits: 0,
    undo: false,
  });
});
it('reflects updated getRowId in the mutation target', () => {
  const { grid, update } = mount({ options: { getRowId: (row) => (row as string[])[0] } });
  update({ options: { getRowId: (row) => (row as string[])[1] } });
  grid.mutations.proposeCell(
    { sourceRow: 0, col: 1, value: 'x' },
    { actor: 'test', origin: 'human' }
  );
  expect(grid.signals.changes.peek()[0].rowId).toBe('aa');
});
it('honors the latest nested click callback when options are replaced', () => {
  const first = jest.fn(),
    second = jest.fn();
  const { cell, update } = mount({ options: { onCellClick: first } });
  update({ options: { onCellClick: second } });
  fireEvent.click(cell()!);
  expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1]);
});
it('moves one visible row down immediately after click', () => {
  const cb = jest.fn();
  const { grid, cell } = mount({ enableKeyboardNavigation: true, onKeyDown: cb });
  sorted(grid);
  fireEvent.click(cell()!);
  fireEvent.keyDown(grid.getContainer(), { key: 'ArrowDown' });
  expect(grid.selection.getActive()?.row).toBe(1);
});
