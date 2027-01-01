/**
 * @jest-environment jsdom
 */

import { Zengrid } from '../grid-core';

describe('columns.getState / columns.applyState contract', () => {
  let container: HTMLElement;
  let grid: Zengrid;
  let origClientWidth: PropertyDescriptor | undefined;
  let origClientHeight: PropertyDescriptor | undefined;

  beforeEach(() => {
    origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    origClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 600 });

    container = document.createElement('div');
    container.style.width = '800px';
    container.style.height = '600px';
    document.body.appendChild(container);
    grid = new Zengrid(container, {
      rowCount: 3,
      colCount: 2,
      rowHeight: 30,
      colWidth: 100,
      columns: [
        { field: 'name', header: 'Name', width: 100, sortable: true, filterable: true },
        { field: 'age', header: 'Age', width: 120, sortable: true, filterable: true },
      ],
    });
    grid.setData([
      ['Bob', 30],
      ['Alice', 25],
      ['Carol', 35],
    ]);
  });

  afterEach(() => {
    grid.destroy();
    container.remove();
    if (origClientWidth) {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth);
    } else {
      delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    }
    if (origClientHeight) {
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientHeight);
    } else {
      delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
    }
  });

  it('reads and applies column state with selective options without touching sort or filter state', () => {
    grid.sort.setState([{ column: 0, direction: 'asc' }]);
    grid.filter.set(1, 'greaterThan', 20);

    const initial = grid.columns.getState();
    expect(initial).toHaveLength(2);
    expect(initial[0].width).toBe(100);
    expect(initial[0].visible).toBe(true);

    const sortBefore = grid.sort.getState();
    const filterBefore = grid.filter.getState();

    // Only apply width — visibility and order must remain unchanged.
    grid.columns.applyState(
      [
        { ...initial[0], width: 240, visible: false, order: 1 },
        { ...initial[1], width: 180, visible: true, order: 0 },
      ],
      { applyWidth: true, applyVisibility: false, applyOrder: false }
    );

    const afterWidthOnly = grid.columns.getState();
    expect(afterWidthOnly[0].width).toBe(240);
    expect(afterWidthOnly[1].width).toBe(180);
    expect(afterWidthOnly[0].visible).toBe(true);
    expect(afterWidthOnly[0].order).toBe(initial[0].order);

    // Now apply visibility and order too.
    grid.columns.applyState(
      [
        { ...initial[0], width: 300, visible: false, order: 1 },
        { ...initial[1], width: 200, visible: true, order: 0 },
      ],
      { applyWidth: false, applyVisibility: true, applyOrder: true }
    );

    const afterVisOrder = grid.columns.getState();
    expect(afterVisOrder[0].width).toBe(240);
    expect(afterVisOrder[0].visible).toBe(false);
    expect(afterVisOrder[0].order).toBe(1);
    expect(afterVisOrder[1].order).toBe(0);

    // Sort and filter state must be untouched.
    expect(grid.sort.getState()).toEqual(sortBefore);
    expect(grid.filter.getState()).toEqual(filterBefore);
  });
});
