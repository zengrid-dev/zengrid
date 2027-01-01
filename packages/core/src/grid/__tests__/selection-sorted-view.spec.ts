/**
 * Regression specs for shift-range selection and the SelectionApi coordinate
 * contract on a sorted/filtered grid.
 *
 * The grid renders rows in VIEW order while selection ranges are stored in
 * SOURCE indices. A shift-selected span is the set of VIEW rows between the
 * anchor and the focus; mapping only the two endpoints to source indices and
 * interpolating a numeric interval selects the wrong rows whenever view order
 * differs from source order.
 */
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

// Sorting by name ascending yields view order Alpha(2), Beta(0), Charlie(3),
// Delta(1) — viewIndices [2, 0, 3, 1], so any multi-row span has non-contiguous
// source indices.
const DATA: unknown[][] = [
  ['Beta', 2],
  ['Delta', 4],
  ['Alpha', 1],
  ['Charlie', 3],
];

function makeGrid(): Zengrid {
  const g = new Zengrid(container, {
    rowCount: 4,
    colCount: 2,
    rowHeight: 30,
    colWidth: 100,
    enableMultiSelection: true,
    columns: [
      { field: 'name', header: 'Name' },
      { field: 'score', header: 'Score' },
    ],
  });
  g.setData(DATA as any[][]);
  return g;
}

function cellAt(viewRow: number, col: number): HTMLElement {
  const cell = container.querySelector(
    `.zg-cell[data-row="${viewRow}"][data-col="${col}"]`
  ) as HTMLElement;
  expect(cell).toBeTruthy();
  return cell;
}

function click(cell: HTMLElement, init: MouseEventInit = {}): void {
  cell.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
}

function key(keyName: string, init: KeyboardEventInit = {}): void {
  container.dispatchEvent(
    new KeyboardEvent('keydown', { key: keyName, bubbles: true, ...init })
  );
}

function selectedSourceRows(): number[] {
  const rows = new Set<number>();
  for (const r of grid.selection.getRanges()) {
    for (let row = r.startRow; row <= r.endRow; row++) rows.add(row);
  }
  return Array.from(rows).sort((a, b) => a - b);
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

describe('shift-range selection on a sorted grid', () => {
  it('mouse shift-click selects exactly the view rows between the endpoints', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0); // view: Alpha(2), Beta(0), Charlie(3), Delta(1)
    await flushAsyncWork();

    click(cellAt(0, 0)); // anchor: view row 0 = source 2 (Alpha)
    click(cellAt(2, 0), { shiftKey: true }); // focus: view row 2 = source 3 (Charlie)

    // The visual span is view rows 0-2 → source rows {2, 0, 3}. A source
    // interval between the endpoints (2..3) would drop source row 0.
    expect(selectedSourceRows()).toEqual([0, 2, 3]);
  });

  it('mouse shift-click does not pull in rows outside the visual span', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0);
    await flushAsyncWork();

    click(cellAt(0, 0)); // source 2
    click(cellAt(1, 0), { shiftKey: true }); // source 0

    // Span = view rows 0-1 → source rows {2, 0}. Source row 1 (Delta, view
    // row 3) lies inside the source interval 0..2 but outside the visual span.
    expect(selectedSourceRows()).toEqual([0, 2]);
  });

  it('mouse shift-click after filtering does not select hidden rows', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0); // view: Alpha(2), Beta(0), Charlie(3), Delta(1)
    await flushAsyncWork();
    grid.filter.set(0, 'notEquals', 'Charlie'); // hide source row 3
    await flushAsyncWork();

    click(cellAt(0, 0)); // source 2
    click(cellAt(1, 0), { shiftKey: true }); // source 0

    expect(selectedSourceRows()).toEqual([0, 2]);
    expect(grid.selection.isSelected(3, 0)).toBe(false);
  });

  it('keyboard shift-arrow selects exactly the view rows between anchor and focus', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0);
    await flushAsyncWork();

    key('ArrowDown'); // anchor at view (0,0) = source 2
    key('ArrowDown', { shiftKey: true }); // extend to view row 1 = source 0

    expect(selectedSourceRows()).toEqual([0, 2]);

    key('ArrowDown', { shiftKey: true }); // extend to view row 2 = source 3
    expect(selectedSourceRows()).toEqual([0, 2, 3]);
  });

  it('clipboard copy writes exactly the visual range, in view order', async () => {
    const write = jest.fn().mockResolvedValue(undefined);
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { write, writeText },
      configurable: true,
    });
    (globalThis as any).ClipboardItem = class {
      constructor(public data: unknown) {}
    };

    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0);
    await flushAsyncWork();

    const copies: string[] = [];
    grid.on('copy', (d) => copies.push((d as { data: string }).data));

    click(cellAt(0, 0));
    click(cellAt(2, 0), { shiftKey: true });
    key('c', { ctrlKey: true });
    await flushAsyncWork();

    expect(copies.length).toBe(1);
    // View rows 0-2 display Alpha, Beta, Charlie (source rows 2, 0, 3) — the
    // selected column, in view order.
    expect(copies[0]).toBe('Alpha\nBeta\nCharlie');
  });
});

describe('SelectionApi coordinate contract (Issue B)', () => {
  it('getActive returns source coordinates after an interactive click on a sorted grid', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0);
    await flushAsyncWork();

    click(cellAt(0, 0)); // view row 0 displays source row 2 (Alpha)
    await flushAsyncWork();

    expect(grid.selection.getActive()).toEqual({ row: 2, col: 0 });
  });

  it('getActive returns source coordinates with no sort applied', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    click(cellAt(1, 0));
    await flushAsyncWork();

    expect(grid.selection.getActive()).toEqual({ row: 1, col: 0 });
  });

  it('setActive takes source coordinates and stores the view position internally', async () => {
    grid = makeGrid();
    await flushAsyncWork();
    grid.toggleSort(0); // source 1 (Delta) sits at view row 3
    await flushAsyncWork();

    grid.selection.setActive({ row: 1, col: 0 });

    const internal = grid.getStore().get('selection.active') as CellRef;
    expect(internal).toEqual({ row: 3, col: 0 });
    expect(grid.selection.getActive()).toEqual({ row: 1, col: 0 });
  });

  it('getActive maps the stored view position back to source after a re-sort', async () => {
    grid = makeGrid();
    await flushAsyncWork();

    grid.selection.selectCell(0, 0); // source row 0 (Beta), also view row 0
    expect(grid.selection.getActive()).toEqual({ row: 0, col: 0 });

    grid.toggleSort(0); // view row 0 now displays source row 2 (Alpha)
    await flushAsyncWork();

    // The active cell is position-pinned internally (view coordinates), so the
    // public source-coordinate readout tracks whatever row now sits there.
    expect(grid.selection.getActive()).toEqual({ row: 2, col: 0 });
  });
});
