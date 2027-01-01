import './setup';
import { act } from '@testing-library/react';
import { mount, sorted } from './shared';
import type { GridOptions, Zengrid } from '../src';

it('accepts manager handles, preserves method receivers and cleans up in reverse order', () => {
  const log: string[] = [];
  const handles = [
    () => ({
      name: 'notes',
      detach() {
        log.push(this.name);
      },
    }),
    () => ({
      name: 'history',
      destroy() {
        log.push(this.name);
      },
    }),
  ];
  const grid = mount({ extensions: handles });
  grid.update({ extensions: handles.slice() });
  expect(log).toEqual([]);
  grid.update({ extensions: [] });
  expect(log).toEqual(['history', 'notes']);
  grid.unmount();
  expect(log).toHaveLength(2);
});

it('applies licensed provider inputs, preserving sorted and filtered rows across structural changes', () => {
  const rowStyleProvider: GridOptions['rowStyleProvider'] = {
    getRowStyle: () => ({ classes: ['premium-row'] }),
  };
  const colPinProvider = { getPinned: () => ({ left: [0], right: [] }) };
  const detach = jest.fn();
  const attach = jest.fn((grid: Zengrid) => {
    expect(grid.rows.getSourceRowCount()).toBe(3);
    return { detach };
  });
  const result = mount({ rowStyleProvider, extensions: [attach] });
  expect(result.cell()?.classList.contains('premium-row')).toBe(true);
  act(() => sorted(result.grid));
  result.update({ colPinProvider });
  expect(result.ref.current).not.toBe(result.grid);
  expect(result.ref.current?.rows.toSourceIndex(0)).toBe(2);
  expect(result.ref.current?.rows.getDisplayedRowCount()).toBe(2);
  expect(detach).toHaveBeenCalledTimes(1);
  result.unmount();
  expect(detach).toHaveBeenCalledTimes(2);
});

it.each([true, false])('keeps array and engine undo/redo after replacement (controlled %s)', (controlled) => {
  const result = mount(
    controlled
      ? {}
      : {
          data: undefined,
          defaultData: [
            ['A', 'aa'],
            ['B', 'bb'],
            ['C', 'cc'],
          ],
        }
  );
  sorted(result.grid);
  result.grid.editing.startEdit({ row: 0, col: 1 }, 'changed');
  result.grid.editing.commitEdit();
  const ready = jest.fn();
  result.update({ colPinProvider: { getPinned: () => ({ left: [0], right: [] }) }, onReady: ready });
  const next = result.ref.current!;
  expect(next.getData(2, 1)).toBe('changed');
  expect(next.undoRedo.canUndo()).toBe(true);
  expect(next.signals.canUndo.peek()).toBe(true);
  next.undoRedo.undo();
  expect(next.getData(2, 1)).toBe('cc');
  result.update({});
  expect(result.ref.current!.undoRedo.getRedoCount()).toBe(1);
  result.ref.current!.undoRedo.redo();
  expect(result.ref.current!.getData(2, 1)).toBe('changed');
  result.unmount();
});

it('does not apply previous history or selection to an unrelated schema and dataset', () => {
  const result = mount();
  sorted(result.grid);
  result.grid.selection.selectCell(2, 1);
  result.grid.editing.startEdit({ row: 0, col: 1 }, 'changed');
  result.grid.editing.commitEdit();
  result.update({
    columns: [{ field: 'sku', header: 'SKU' }],
    data: [['D']],
    colPinProvider: { getPinned: () => ({ left: [0], right: [] }) },
  });
  const next = result.ref.current!;
  expect(next.getData(0, 0)).toBe('D');
  expect(next.undoRedo.canUndo()).toBe(false);
  expect(next.selection.getRanges()).toEqual([]);
  result.unmount();
});

it('binds the initial and updated zero-based page in the controlled pipeline', () => {
  const result = mount({
    pagination: { enabled: true, pageSize: 1 },
    currentPage: 1,
    sortState: [{ column: 0, direction: 'desc' }],
    filterState: [{ column: 0, conditions: [{ operator: 'notEquals', value: 'B' }] }],
  });
  expect(result.grid.rows.toSourceIndex(0)).toBe(0);
  result.update({ currentPage: 0 });
  expect(result.grid.rows.toSourceIndex(0)).toBe(2);
  result.unmount();
});

it('repaints a replacement dataset with the same sorted and filtered indices', () => {
  const result = mount({
    sortState: [{ column: 0, direction: 'desc' }],
    filterState: [{ column: 0, conditions: [{ operator: 'notEquals', value: 'A' }] }],
  });
  result.update({
    data: [
      ['A', 'aa'],
      ['B', 'bb'],
      ['D', 'dd'],
    ],
  });
  expect(result.cell()?.textContent).toBe('D');
  result.unmount();
});
