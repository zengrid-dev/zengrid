import './setup';
import { act, fireEvent } from '@testing-library/react';
import { mount, sorted, rows } from './shared';
import type { Zengrid } from '../src/index';

function scroll(grid: Zengrid) {
  grid.getGridApi().fireEvent('scroll', {
    visibleRange: { startRow: 0, endRow: 3, startCol: 0, endCol: 2 },
    scrollTop: 1,
    scrollLeft: 0,
  });
}
function pending() {
  let resolve!: (data: string[][]) => void;
  const promise = new Promise<string[][]>((res) => {
    resolve = res;
  });
  const supplier = jest.fn(() => promise);
  return { supplier, resolve };
}
it('does not replay a stale infinite-scroll response over replacement React data', async () => {
  const { supplier, resolve } = pending();
  const { grid, update } = mount({
    infiniteScrolling: { enabled: true },
    onLoadMoreRows: supplier,
  });
  scroll(grid);
  expect(supplier).toHaveBeenCalled();
  update({ data: [['X', 'new']] });
  expect(grid.getData(0, 0)).toBe('X');
  await act(async () => {
    resolve([['D', 'old']]);
  });
  expect(grid.getData(0, 0)).toBe('X');
});
it('discards an infinite-scroll resolution after unmount', async () => {
  const { supplier, resolve } = pending();
  const { grid, unmount, props } = mount({
    infiniteScrolling: { enabled: true },
    onLoadMoreRows: supplier,
  });
  scroll(grid);
  expect(supplier).toHaveBeenCalled();
  unmount();
  await act(async () => {
    resolve([['D', 'old']]);
  });
  expect(props.data).toEqual(rows());
});
it('does not push loaded rows into the parent array', async () => {
  const { supplier, resolve } = pending();
  const { grid, props } = mount({ infiniteScrolling: { enabled: true }, onLoadMoreRows: supplier });
  scroll(grid);
  await act(async () => {
    resolve([['D', 'dd']]);
  });
  expect(grid.getData(3, 0)).toBe('D');
  expect(props.data).toEqual(rows());
});
it('loads the newest infinite scroll callback after rerender', async () => {
  const first = jest.fn(async () => []),
    next = jest.fn(async () => []);
  const { grid, update } = mount({ infiniteScrolling: { enabled: true }, onLoadMoreRows: first });
  update({ onLoadMoreRows: next });
  scroll(grid);
  await act(async () => {});
  expect([first.mock.calls.length, next.mock.calls.length]).toEqual([0, 1]);
});
it('emits the visible value when clicking a reordered column under sort and filter', () => {
  const cb = jest.fn();
  const { grid, cell } = mount({ onCellClick: cb });
  sorted(grid);
  const [a, b] = grid.columns.getState();
  grid.columns.applyState([
    { ...a, order: 1 },
    { ...b, order: 0 },
  ]);
  expect(grid.rows.getDisplayedValue(0, 0)).toBe('cc');
  fireEvent.click(cell()!);
  expect(cb.mock.calls[0][0].value).toBe('cc');
});
it('does not call a stale React callback after removal', () => {
  const cb = jest.fn();
  const { update, cell } = mount({ onCellClick: cb });
  update({ onCellClick: undefined });
  fireEvent.click(cell()!);
  expect(cb).not.toHaveBeenCalled();
});
it('removes a provider subscription as soon as its prop is cleared', () => {
  const off = jest.fn();
  const subscribe = jest.fn(() => off);
  const { update } = mount({
    options: { rowStyleProvider: { getRowStyle: () => undefined, subscribe } },
  });
  expect(subscribe).toHaveBeenCalledTimes(1);
  update({ options: {} });
  expect(off).toHaveBeenCalledTimes(1);
});
it('disposes provider subscriptions on unmount', () => {
  const off = jest.fn();
  const { unmount } = mount({
    options: { rowStyleProvider: { getRowStyle: () => undefined, subscribe: () => off } },
  });
  unmount();
  expect(off).toHaveBeenCalledTimes(1);
});
it('preserves host and theme classes on initial mount', () => {
  const { grid } = mount({ className: 'orders', theme: 'dark' });
  expect(grid.getContainer().classList.contains('orders')).toBe(true);
  expect(grid.getContainer().classList.contains('zg-theme-dark')).toBe(true);
  expect(grid.getContainer().classList.contains('zg-grid')).toBe(true);
});

it('shares untouched rows and isolates the first edited source row', () => {
  const { grid, props } = mount();
  const raw = () => grid.getStore().get('rows.raw') as string[][];
  expect(raw()).not.toBe(props.data);
  expect(raw()[2]).toBe(props.data![2]);
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'local');
  grid.editing.commitEdit();
  expect(raw()[2]).not.toBe(props.data![2]);
  expect(raw()[1]).toBe(props.data![1]);
  expect(grid.getData(2, 1)).toBe('local');
  grid.undoRedo.undo();
  expect(grid.getData(2, 1)).toBe('cc');
  grid.undoRedo.redo();
  expect(grid.getData(2, 1)).toBe('local');
  expect(props.data).toEqual(rows());
});

it('preserves the active dataset while an obsolete loader and its successor settle', async () => {
  const first = pending(),
    second = pending();
  const { grid, update } = mount({
    infiniteScrolling: { enabled: true },
    onLoadMoreRows: first.supplier,
  });
  scroll(grid);
  update({ onLoadMoreRows: second.supplier });
  grid.getGridApi().fireEvent('scroll', {
    visibleRange: { startRow: 1, endRow: 3, startCol: 0, endCol: 2 },
    scrollTop: 30,
    scrollLeft: 0,
  });
  expect(second.supplier).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve([['stale', 'old']]));
  expect(grid.getGridApi().getMethod('infiniteScroll', 'isLoading')?.()).toBe(true);
  await act(async () => second.resolve([['X', 'new']]));
  expect(grid.getData(3, 0)).toBe('X');
});

it('keeps the clicked source coordinate for a cancelled and released navigation key', () => {
  const down = jest.fn((payload) => payload.preventDefault()),
    up = jest.fn();
  const { grid, cell } = mount({ enableKeyboardNavigation: true, onKeyDown: down, onKeyUp: up });
  sorted(grid);
  fireEvent.click(cell()!);
  fireEvent.keyDown(grid.getContainer(), { key: 'ArrowDown' });
  fireEvent.keyUp(grid.getContainer(), { key: 'ArrowDown' });
  expect(grid.selection.getActive()).toEqual({ row: 2, col: 0 });
  expect(down.mock.calls[0][0].cell).toEqual({ row: 2, col: 0 });
  expect(up.mock.calls[0][0].cell).toEqual({ row: 2, col: 0 });
});

it('applies cell defaults and pooling changes without losing sort or the active data', () => {
  const { grid, cell, update } = mount();
  sorted(grid);
  update({ enableCellPooling: false, cellOverflow: { mode: 'wrap' } });
  expect(cell()?.textContent).toBe('C');
  expect(cell()?.classList.contains('zg-cell-overflow-wrap')).toBe(true);
  expect(grid.getGridApi().getMethod('rendering', 'getStats')?.().poolStats.pooled).toBe(0);
});
