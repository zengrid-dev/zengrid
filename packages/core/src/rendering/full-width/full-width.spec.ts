import { CellPositioner } from '../cell-positioner/cell-positioner';
import { CellPool } from '../cell-pool/cell-pool';
import { RendererRegistry } from '../renderers';
import { VirtualScroller } from '../virtual-scroller';
import type { FullWidthRowProvider } from './full-width';

describe('CellPositioner full-width rows', () => {
  let container: HTMLElement;
  let pool: CellPool;
  let registry: RendererRegistry;
  let scroller: VirtualScroller;
  let positioner: CellPositioner;
  let data: string[][];

  function build(fullWidthProvider?: FullWidthRowProvider): void {
    positioner = new CellPositioner({
      scroller,
      pool,
      registry,
      cellsContainer: container,
      getData: (row, col) => data[row][col],
      getRowData: (row) => ({ label: `row ${row}` }),
      fullWidthProvider,
    });
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    pool = new CellPool({ container, initialSize: 50 });
    registry = new RendererRegistry();
    scroller = new VirtualScroller({
      rowCount: 100,
      colCount: 10,
      rowHeight: 30,
      colWidth: 100,
      viewportWidth: 500,
      viewportHeight: 300,
    });
    data = Array.from({ length: 100 }, (_, row) =>
      Array.from({ length: 10 }, (_, col) => `R${row}C${col}`)
    );
  });

  afterEach(() => {
    positioner.destroy();
    document.body.removeChild(container);
  });

  it('draws a full-width row as one cell spanning the whole content width', () => {
    build({ getFullWidthRow: (row) => (row === 2 ? { value: 'BANNER' } : undefined) });
    positioner.renderVisibleCells(0, 0);

    const fw = pool.acquire('2-fw');
    expect(fw.classList.contains('zg-cell-full-width')).toBe(true);
    expect(fw.getAttribute('data-full-width')).toBe('true');
    expect(fw.style.left).toBe('0px');
    // 10 columns * 100px = full content width.
    expect(fw.style.width).toBe('1000px');
    expect(fw.style.top).toBe('60px'); // row 2 at 2 * 30px
    expect(fw.style.height).toBe('30px');
    expect(fw.textContent).toBe('BANNER');
  });

  it('skips the per-column cells of a full-width row', () => {
    build({ getFullWidthRow: (row) => (row === 2 ? {} : undefined) });
    positioner.renderVisibleCells(0, 0);

    // No normal cell is rendered for the full-width row...
    expect(container.querySelector('[data-row="2"][data-col="0"]')).toBeNull();
    expect(container.querySelector('[data-row="2"][data-col="5"]')).toBeNull();
    expect(container.querySelector('[data-row="2"][data-full-width="true"]')).not.toBeNull();
    // ...but neighbouring rows render normally.
    expect(container.querySelector('[data-row="1"][data-col="0"]')).not.toBeNull();
    expect(container.querySelector('[data-row="3"][data-col="0"]')).not.toBeNull();
  });

  it('applies provider classes and inline styles to the full-width cell', () => {
    build({
      getFullWidthRow: (row) =>
        row === 0 ? { classes: ['banner', 'group'], style: { 'background-color': 'rgb(0, 0, 0)' } } : undefined,
    });
    positioner.renderVisibleCells(0, 0);

    const fw = pool.acquire('0-fw');
    expect(fw.classList.contains('banner')).toBe(true);
    expect(fw.classList.contains('group')).toBe(true);
    expect(fw.style.backgroundColor).toBe('rgb(0, 0, 0)');
  });

  it('renders normally for every row when no provider is set', () => {
    build(undefined);
    positioner.renderVisibleCells(0, 0);
    expect(container.querySelector('[data-row="2"][data-col="0"]')).not.toBeNull();
    expect(container.querySelector('[data-full-width="true"]')).toBeNull();
  });
});
