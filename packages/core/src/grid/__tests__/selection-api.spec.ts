import { Zengrid } from '../grid-core';
import { resetTracking } from '../../reactive/tracking';
import { resetDebug } from '../../reactive/debug';
import { resetScheduler } from '../../reactive/effect-scheduler';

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
    enableMultiSelection: true,
    columns: [
      { field: 'name', header: 'Name' },
      { field: 'score', header: 'Score' },
    ],
  });
  g.setData([
    ['Charlie', 10],
    ['Alice', 30],
    ['Bob', 20],
  ]);
  return g;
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

describe('grid.selection', () => {
  it('exposes and drives the selection state', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    expect(grid.selection.hasSelection()).toBe(false);
    expect(grid.selection.getRanges()).toEqual([]);
    expect(grid.selection.getActive()).toBeNull();

    grid.selection.selectCell(1, 0);
    expect(grid.selection.hasSelection()).toBe(true);
    expect(grid.selection.isSelected(1, 0)).toBe(true);
    expect(grid.selection.getActive()).toEqual({ row: 1, col: 0 });
  });

  it('selects rows and ranges in source coordinates', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectRows(0, 1);
    const ranges = grid.selection.getRanges();
    expect(ranges.length).toBeGreaterThan(0);
    expect(grid.selection.isRowSelected(0)).toBe(true);
    expect(grid.selection.isRowSelected(1)).toBe(true);
    expect(grid.selection.isRowSelected(2)).toBe(false);
  });

  it('reports selected columns and whole-column membership', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectColumns(1, 1);
    expect(grid.selection.isColumnSelected(1)).toBe(true);
    expect(grid.selection.isColumnSelected(0)).toBe(false);
    expect(grid.selection.getSelectedColumns()).toEqual([1]);
    // whole-column selections are not whole-row selections
    expect(grid.selection.getSelectedRows()).toEqual([]);
  });

  it('reports selected rows for whole-row selections', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectRows(0, 1);
    expect(grid.selection.getSelectedRows()).toEqual([0, 1]);
    expect(grid.selection.getSelectedColumns()).toEqual([]);
  });

  it('reports selected rows/columns ascending regardless of selection order', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectRows(2, 2);
    grid.selection.selectRows(0, 0, true);
    grid.selection.selectColumns(1, 1, true);
    grid.selection.selectColumns(0, 0, true);

    expect(grid.selection.getSelectedRows()).toEqual([0, 2]);
    expect(grid.selection.getSelectedColumns()).toEqual([0, 1]);
  });

  it('column/row accessors no-op safely when selection is disabled', async () => {
    grid = new Zengrid(container, {
      rowCount: 2,
      colCount: 1,
      rowHeight: 30,
      colWidth: 100,
      enableSelection: false,
      columns: [{ field: 'name', header: 'Name' }],
    });
    grid.setData([['A'], ['B']]);
    await flushAsyncWork();

    expect(grid.selection.isColumnSelected(0)).toBe(false);
    expect(grid.selection.getSelectedRows()).toEqual([]);
    expect(grid.selection.getSelectedColumns()).toEqual([]);
  });

  it('selectAll defaults to the current source row count', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectAll();
    expect(grid.selection.isRowSelected(0)).toBe(true);
    expect(grid.selection.isRowSelected(2)).toBe(true);
  });

  it('clears the selection and the active cell', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectCell(2, 1);
    expect(grid.selection.hasSelection()).toBe(true);

    grid.selection.clear();
    expect(grid.selection.hasSelection()).toBe(false);
    expect(grid.selection.getActive()).toBeNull();
  });

  it('no-ops safely when selection is disabled', async () => {
    grid = new Zengrid(container, {
      rowCount: 2,
      colCount: 1,
      rowHeight: 30,
      colWidth: 100,
      enableSelection: false,
      columns: [{ field: 'name', header: 'Name' }],
    });
    grid.setData([['A'], ['B']]);
    await flushAsyncWork();

    expect(() => grid.selection.selectCell(0, 0)).not.toThrow();
    expect(grid.selection.hasSelection()).toBe(false);
    expect(grid.selection.getRanges()).toEqual([]);
  });

  it('stores interactive clicks in source coordinates and highlights the sorted row', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    // Sort by name ascending: view order becomes Alice(1), Bob(2), Charlie(0).
    grid.toggleSort(0);
    await flushAsyncWork();

    const cell = container.querySelector('.zg-cell[data-row="0"][data-col="0"]') as HTMLElement;
    expect(cell).toBeTruthy();
    cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushAsyncWork();

    // The top visible row displays source row 1 (Alice), so the stored range
    // must reference the source index, not the view index.
    expect(grid.selection.getRanges()).toEqual([
      { startRow: 1, endRow: 1, startCol: 0, endCol: 0 },
    ]);
    expect(grid.selection.isSelected(1, 0)).toBe(true);
    expect(grid.selection.isSelected(0, 0)).toBe(false);

    // Highlighting maps back: the selected class lands on the view row that
    // displays source row 1.
    const highlighted = container.querySelector('.zg-cell-selected') as HTMLElement;
    expect(highlighted).toBeTruthy();
    expect(highlighted.getAttribute('data-row')).toBe('0');
  });
});
