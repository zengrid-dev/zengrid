import { Zengrid } from '../../grid';

describe('Scroll compression integration (real Zengrid, 1M+ rows)', () => {
  const ROW_COUNT = 1_000_000;
  const ROW_HEIGHT = 30;
  const VIEWPORT_HEIGHT = 600;
  const VIEWPORT_WIDTH = 800;

  let container: HTMLElement;
  let grid: Zengrid;

  beforeEach(() => {
    container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: VIEWPORT_WIDTH, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: VIEWPORT_HEIGHT, configurable: true });
    document.body.appendChild(container);

    grid = new Zengrid(container, {
      rowCount: ROW_COUNT,
      colCount: 2,
      rowHeight: ROW_HEIGHT,
      colWidth: 120,
      columns: [
        { field: 'id', header: 'ID', width: 120 },
        { field: 'name', header: 'Name', width: 120 },
      ],
    });
    grid.render();
  });

  afterEach(() => {
    grid?.destroy();
    container?.remove();
  });

  it('bounds native canvas height for 1M logical rows (30M virtual px)', () => {
    const canvas = container.querySelector('.zg-canvas') as HTMLElement;
    expect(canvas).not.toBeNull();
    const canvasHeight = parseFloat(canvas.style.height);
    expect(canvasHeight).toBeGreaterThan(0);
    expect(canvasHeight).toBeLessThan(17_895_697);
    expect(canvasHeight).toBeLessThan(ROW_COUNT * ROW_HEIGHT);
  });

  it('maps scroll.toCell accurately for first, middle, and last rows without double conversion', () => {
    const scrollEl = grid.scroll.getElement() as HTMLElement;
    const canvas = container.querySelector('.zg-canvas') as HTMLElement;
    const canvasHeight = parseFloat(canvas.style.height);

    // First row
    grid.scroll.toCell(0, 0);
    expect(scrollEl.scrollTop).toBe(0);

    // Middle row
    const midRow = 500_000;
    grid.scroll.toCell(midRow, 0);
    const midScrollTop = scrollEl.scrollTop;
    expect(midScrollTop).toBeGreaterThan(0);
    expect(midScrollTop).toBeLessThan(canvasHeight);
    // Roughly halfway through the compressed scroll range
    expect(midScrollTop / (canvasHeight - VIEWPORT_HEIGHT)).toBeCloseTo(0.5, 1);

    // Last row
    const lastRow = ROW_COUNT - 1;
    grid.scroll.toCell(lastRow, 0);
    const lastScrollTop = scrollEl.scrollTop;
    expect(lastScrollTop).toBeGreaterThan(midScrollTop);
    expect(lastScrollTop).toBeLessThanOrEqual(canvasHeight - VIEWPORT_HEIGHT);
  });

  it('positions rendered cells inside bounded canvas and preserves real row heights when compressed', () => {
    const canvas = container.querySelector('.zg-canvas') as HTMLElement;
    const canvasHeight = parseFloat(canvas.style.height);
    const scrollEl = grid.scroll.getElement() as HTMLElement;

    // Jump to middle row and trigger real scroll handling
    grid.scroll.toCell(500_000, 0);
    const midScrollTop = scrollEl.scrollTop;
    scrollEl.dispatchEvent(new Event('scroll'));
    (grid as any).store?.exec?.('rendering:renderCells', midScrollTop, 0);

    const cells = Array.from(container.querySelectorAll('.zg-cell[data-col="0"]')) as HTMLElement[];
    expect(cells.length).toBeGreaterThan(2);

    // Sort by data-row
    const sorted = cells
      .map((el) => ({
        row: Number(el.getAttribute('data-row')),
        top: parseFloat(el.style.top),
        height: parseFloat(el.style.height),
      }))
      .sort((a, b) => a.row - b.row);

    // All cells must be positioned near the DOM scrollTop (well inside bounded canvas)
    for (const c of sorted) {
      expect(c.top).toBeGreaterThanOrEqual(0);
      expect(c.top + c.height).toBeLessThanOrEqual(canvasHeight);
      expect(Math.abs(c.top - midScrollTop)).toBeLessThan(VIEWPORT_HEIGHT * 2);
      expect(c.height).toBe(ROW_HEIGHT);
    }

    // Adjacent rows must retain exact real height (no compression between neighbors)
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].row === sorted[i - 1].row + 1) {
        expect(sorted[i].top - sorted[i - 1].top).toBe(ROW_HEIGHT);
      }
    }
  });
});
