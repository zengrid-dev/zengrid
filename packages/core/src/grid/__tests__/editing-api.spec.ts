import { Zengrid } from '../grid-core';
import { resetTracking } from '../../reactive/tracking';
import { resetDebug } from '../../reactive/debug';
import { resetScheduler } from '../../reactive/effect-scheduler';
import type { CellRef } from '../../types';

let container: HTMLElement;
let grid: Zengrid;

async function flushAsyncWork(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
}

function makeGrid(): Zengrid {
  const g = new Zengrid(container, {
    rowCount: 3,
    colCount: 2,
    rowHeight: 30,
    colWidth: 100,
    columns: [
      { field: 'name', header: 'Name', editable: true, editor: 'text' },
      { field: 'score', header: 'Score', editable: true, editor: 'number' },
    ],
  });
  g.setData([
    ['Alice', 10],
    ['Bob', 20],
    ['Cara', 30],
  ]);
  return g;
}

/**
 * A stand-in EditorManager so the api layer can be exercised without a laid-out
 * DOM. It records the lifecycle calls the plugin routes to it and emits the
 * matching grid events, exactly as the real manager does.
 */
function bindMockManager(g: Zengrid) {
  const calls: string[] = [];
  const mgr = {
    startEdit: jest.fn((_cell: CellRef) => calls.push('start')),
    commitEdit: jest.fn(() => calls.push('commit')),
    cancelEdit: jest.fn(() => calls.push('cancel')),
    destroy: jest.fn(),
  };
  g.getStore().exec('editing:bind', mgr);
  return { mgr, calls };
}

beforeEach(() => {
  resetTracking();
  resetDebug();
  resetScheduler();
  container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 400, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: 300, configurable: true });
  document.body.appendChild(container);
});

afterEach(() => {
  if (grid) grid.destroy();
  if (container.parentNode) container.parentNode.removeChild(container);
});

describe('grid.editing', () => {
  it('exposes the editing handle on the grid facade', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    expect(typeof grid.editing.startEdit).toBe('function');
    expect(grid.editing.isEditing()).toBe(false);
    expect(grid.editing.getActive()).toBeNull();
  });

  it('startEdit drives the manager and reflects the active cell', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    const { mgr } = bindMockManager(grid);

    const cell: CellRef = { row: 0, col: 0 };
    grid.editing.startEdit(cell);

    expect(mgr.startEdit).toHaveBeenCalledWith(cell, undefined);
    expect(grid.editing.isEditing()).toBe(true);
    expect(grid.editing.getActive()).toEqual(cell);
  });

  it('startEdit is a no-op while an edit is already open', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    const { mgr } = bindMockManager(grid);

    grid.editing.startEdit({ row: 0, col: 0 });
    grid.editing.startEdit({ row: 1, col: 1 });

    expect(mgr.startEdit).toHaveBeenCalledTimes(1);
    expect(grid.editing.getActive()).toEqual({ row: 0, col: 0 });
  });

  it('commitEdit and cancelEdit route to the manager and clear the active cell', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    const { mgr } = bindMockManager(grid);

    grid.editing.startEdit({ row: 2, col: 1 });
    grid.editing.commitEdit();
    expect(mgr.commitEdit).toHaveBeenCalledTimes(1);
    expect(grid.editing.isEditing()).toBe(false);

    grid.editing.startEdit({ row: 0, col: 0 });
    grid.editing.cancelEdit();
    expect(mgr.cancelEdit).toHaveBeenCalledTimes(1);
    expect(grid.editing.isEditing()).toBe(false);
  });
});
