import { Zengrid } from '../../../grid/grid-core';
import { Paginator } from '../../../features/pagination';
import { resetTracking } from '../../../reactive/tracking';
import { resetDebug } from '../../../reactive/debug';
import { resetScheduler } from '../../../reactive/effect-scheduler';
import type { GridOptions } from '../../../types';

function makeContainer(): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: 600, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true });
  document.body.appendChild(el);
  return el;
}

const TEN_ROWS = Array.from({ length: 10 }, (_, i) => [i + 1, i % 2 === 0 ? 'even' : 'odd']);

describe('pagination plugin & paginator regressions', () => {
  let container: HTMLElement;
  let grid: Zengrid | undefined;

  beforeEach(() => {
    resetTracking();
    resetDebug();
    resetScheduler();
    container = makeContainer();
    grid = undefined;
  });

  afterEach(() => {
    grid?.destroy();
    if (container.parentNode) container.parentNode.removeChild(container);
  });

  it('keeps click listeners working on top placement', () => {
    grid = new Zengrid(container, {
      rowCount: 10,
      colCount: 2,
      rowHeight: 30,
      colWidth: 100,
      pagination: { enabled: true, pageSize: 2, position: 'top', template: 'simple' },
    } as GridOptions);
    grid.setData(TEN_ROWS);
    grid.render();

    const host = container.querySelector('.zg-pagination-host') as HTMLElement;
    expect(host).toBeTruthy();

    const nextBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === '›');
    expect(nextBtn).toBeTruthy();
    nextBtn!.click();

    expect(grid.getCurrentPage()).toBe(1);
    expect(grid.getStore().get('rows.viewIndices')).toEqual([2, 3]);
  });

  it('keeps both top and bottom placement listeners working independently', () => {
    grid = new Zengrid(container, {
      rowCount: 10,
      colCount: 2,
      rowHeight: 30,
      colWidth: 100,
      pagination: { enabled: true, pageSize: 2, position: 'both', template: 'simple' },
    } as GridOptions);
    grid.setData(TEN_ROWS);
    grid.render();

    const hosts = container.querySelectorAll('.zg-pagination-host');
    expect(hosts.length).toBe(2);

    const topNext = Array.from(hosts[0].querySelectorAll('button')).find((b) => b.textContent === '›');
    topNext!.click();
    expect(grid.getCurrentPage()).toBe(1);

    const bottomNext = Array.from(hosts[1].querySelectorAll('button')).find((b) => b.textContent === '›');
    bottomNext!.click();
    expect(grid.getCurrentPage()).toBe(2);
  });

  it('uses filtered row count for totalPages and info text', () => {
    grid = new Zengrid(container, {
      rowCount: 10,
      colCount: 2,
      rowHeight: 30,
      colWidth: 100,
      pagination: { enabled: true, pageSize: 2, position: 'bottom', template: 'material' },
    } as GridOptions);
    grid.setData(TEN_ROWS);
    grid.render();

    const store = grid.getStore();
    store.set('pipeline.filter', [0, 2, 4]);
    grid.getStore().exec('pagination:update');

    expect(grid.getTotalPages()).toBe(2);
    const info = container.querySelector('.zg-pagination-info')?.textContent;
    expect(info).toContain('Showing 1-2 of 3');
  });

  it('renders Showing 0-0 of 0 when dataset is empty', () => {
    const paginator = new Paginator({ enabled: true, pageSize: 10, template: 'material' });
    const el = paginator.render(
      { currentPage: 0, totalPages: 0, pageSize: 10, totalRows: 0, pageSizeOptions: [10] },
      {
        onPageChange: () => {},
        onPageSizeChange: () => {},
        onFirstPage: () => {},
        onLastPage: () => {},
        onNextPage: () => {},
        onPreviousPage: () => {},
      }
    );
    expect(el.querySelector('.zg-pagination-info')?.textContent).toBe('Showing 0-0 of 0');
  });

  it('never overflows maxPageButtons across totalPages/currentPage/maxPageButtons invariants', () => {
    for (const maxPageButtons of [1, 2, 3, 5, 7, 9]) {
      const paginator = new Paginator({
        enabled: true,
        pageSize: 10,
        template: 'simple',
        maxPageButtons,
      });

      for (const totalPages of [0, 1, 2, 5, 10, 20]) {
        for (let currentPage = 0; currentPage < Math.max(1, totalPages); currentPage++) {
          const el = paginator.render(
            {
              currentPage,
              totalPages,
              pageSize: 10,
              totalRows: totalPages * 10,
              pageSizeOptions: [10],
            },
            {
              onPageChange: () => {},
              onPageSizeChange: () => {},
              onFirstPage: () => {},
              onLastPage: () => {},
              onNextPage: () => {},
              onPreviousPage: () => {},
            }
          );

          const pageNums = Array.from(el.querySelectorAll('button'))
            .map((b) => b.textContent)
            .filter((t) => t !== '‹' && t !== '›')
            .map((t) => Number(t));

          expect(pageNums.length).toBeLessThanOrEqual(maxPageButtons);
          expect(pageNums.length).toBe(Math.min(totalPages, maxPageButtons));

          for (let i = 1; i < pageNums.length; i++) {
            expect(pageNums[i]).toBeGreaterThan(pageNums[i - 1]);
          }
          if (totalPages > 0 && maxPageButtons >= 2) {
            expect(pageNums[0]).toBe(1);
            expect(pageNums[pageNums.length - 1]).toBe(totalPages);
          }
        }
      }
    }
  });

  it('detaches created pagination hosts and restores scrollContainer insets on destroy', () => {
    grid = new Zengrid(container, {
      rowCount: 10,
      colCount: 2,
      rowHeight: 30,
      colWidth: 100,
      pagination: { enabled: true, pageSize: 2, position: 'both', template: 'material' },
    } as GridOptions);
    grid.setData(TEN_ROWS);
    grid.render();

    expect(container.querySelectorAll('.zg-pagination-host').length).toBe(2);
    const scrollContainer = container.querySelector('.zg-scroll-container') as HTMLElement | null;
    if (scrollContainer) {
      expect(scrollContainer.style.top).toBe('56px');
      expect(scrollContainer.style.bottom).toBe('56px');
    }

    grid.destroy();
    grid = undefined;

    expect(container.querySelectorAll('.zg-pagination-host').length).toBe(0);
    if (scrollContainer) {
      expect(scrollContainer.style.top).toBe('0px');
      expect(scrollContainer.style.bottom).toBe('0px');
    }
  });
});
