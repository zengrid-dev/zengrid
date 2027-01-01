/** @jest-environment jsdom */
import { Zengrid } from '../../grid/grid-core';
import { layoutViewportTop } from '../dom/viewport-insets';
import { FilterableHeaderRenderer } from '../../rendering/headers/renderers/filterable-header-renderer';
import type { HeaderRenderParams } from '../../rendering/headers/header-renderer.interface';
import { FilterChipBar } from './filter-chip-bar';

function setupHeader() {
  const renderer = new FilterableHeaderRenderer();
  const el = document.createElement('div');
  const emit = jest.fn();
  const params: HeaderRenderParams = {
    columnIndex: 3, width: 160, height: 40, emit,
    column: { field: 'review', header: 'Review', sortable: true, filterable: true },
    config: { text: 'Review', type: 'filterable', interactive: true, filterIndicator: { show: true } },
  };
  renderer.render(el, params);
  const button = el.querySelector('button')!;
  return { renderer, el, emit, params, button };
}

it('names the filter control, updates its indicator and handles custom icons as plain text', () => {
  const { renderer, el, emit, params, button } = setupHeader();
  expect(button.getAttribute('aria-label')).toBe('Filter Review');
  expect(button.querySelector('svg')).toBeTruthy();
  const config = { ...params.config, text: 'Item', filterIndicator: { show: true, icon: '<i>' } };
  renderer.update(el, { ...params, config, hasFilter: true, columnIndex: 1 });
  expect(button.getAttribute('aria-label')).toBe('Filter Item (active)');
  expect(button.textContent).toBe('<i>');
  expect(button.children).toHaveLength(0);
  button.click();
  expect(emit).toHaveBeenCalledWith('header:filter:click', expect.objectContaining({
    hasActiveFilter: true, columnIndex: 1, anchorElement: button,
  }));
  renderer.update(el, params);
  expect(button.querySelector('svg')).toBeTruthy();
  renderer.update(el, { ...params, config: { ...params.config, filterIndicator: { show: false } } });
  expect(el.querySelector('button')).toBeNull();
  renderer.update(el, params);
  expect(el.querySelectorAll('button')).toHaveLength(1);
  renderer.destroy(el);
  button.click();
  expect(emit).toHaveBeenCalledTimes(1);
});

it.each([' ', 'Enter'])('keeps %p on the filter button from sorting the header', key => {
  const { renderer, button, emit, el } = setupHeader();
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  button.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  button.click();
  expect(emit.mock.calls.map(([name]) => name)).toEqual(['header:filter:click']);
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  expect(emit).toHaveBeenCalledWith('header:sort:click', expect.anything());
  renderer.destroy(el);
});

it('keeps wrapped chips above pinned and scrolling rows on resize, clear and teardown', () => {
  const viewport = document.createElement('div');
  viewport.innerHTML = '<div class="zg-header"></div><div class="zg-scroll-container"></div>' +
    '<div class="zg-pinned-top"></div>';
  document.body.append(viewport);
  const [header, scroll, pinned] = Array.from(viewport.children) as HTMLElement[];
  Object.defineProperty(header, 'offsetHeight', { value: 40 });
  const previous = globalThis.ResizeObserver;
  let resize = () => {};
  const disconnect = jest.fn();
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) { resize = () => callback([], this); }
    observe() {}
    unobserve() {}
    disconnect = disconnect;
  };
  let query = 'check';
  const bar = new FilterChipBar(viewport,
    () => ({ type: 'model', models: [], quickFilter: { query, columns: null } }),
    { getColumnLabelByField: s => s, getColumnLabelByIndex: String },
    { clearQuickFilter: jest.fn(), clearAllFilters: jest.fn(), applyStructuredRoot: jest.fn() }
  );
  try {
    bar.render();
    const chips = viewport.querySelector<HTMLElement>('.zg-filter-chip-bar')!;
    let height = 42;
    Object.defineProperty(chips, 'offsetHeight', { get: () => height });
    for (height of [42, 76, 110, 42]) {
      resize();
      expect(chips.style.top).toBe('40px');
      expect(scroll.style.top).toBe((40 + height) + 'px');
      expect(pinned.style.top).toBe(scroll.style.top);
    }
    query = '';
    bar.render();
    expect(scroll.style.top).toBe('40px');
    expect(pinned.style.top).toBe('40px');
  } finally {
    bar.destroy();
    viewport.remove();
    globalThis.ResizeObserver = previous;
  }
  expect(disconnect).toHaveBeenCalled();
});

it('stacks chips, top pagination and rows without overlapping after updates', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const grid = new Zengrid(host, {
    rowCount: 3, colCount: 1, colWidth: 180, rowHeight: 30, autoRender: false,
    columns: [{ field: 'item', header: 'Item', filterable: true }],
    pagination: { enabled: true, pageSize: 1, position: 'both' },
  });
  try {
    grid.setData([['A'], ['B'], ['C']]);
    grid.render();
    const el = (selector: string) => host.querySelector<HTMLElement>('.zg-' + selector)!;
    const chips = el('filter-chip-bar');
    const header = el('header');
    Object.defineProperty(header, 'offsetHeight', { get: () => parseFloat(header.style.height) });
    Object.defineProperty(chips, 'offsetHeight', { get: () => chips.style.display === 'none' ? 0 : 43 });
    grid.filter.set(0, 'notEquals', 'C');
    const top = el('pagination-host');
    const scroll = el('scroll-container');
    expect(chips.style.top).toBe('40px');
    expect(top.style.top).toBe('83px');
    expect(scroll.style.top).toBe('139px');
    grid.pagination.next();
    expect(scroll.style.top).toBe('139px');
    grid.updateOptions({ headerHeight: 50 });
    expect(chips.style.top).toBe('50px');
    expect(top.style.top).toBe('93px');
    expect(scroll.style.top).toBe('149px');
    grid.filter.clear();
    expect(top.style.top).toBe('50px');
    expect(scroll.style.top).toBe('106px');
    expect(scroll.style.bottom).toBe('56px');
  } finally {
    grid.destroy();
    host.remove();
  }
});

it('preserves band order across 256 seeded combinations of nested grids, filters and pagers', () => {
  const viewport = document.createElement('div');
  const bands = ['header', 'filter-chip-bar', 'pagination-host--top', 'pinned-top', 'scroll-container'];
  const nodes = bands.map(name => {
    const node = document.createElement('div');
    node.className = 'zg-' + name;
    return node;
  });
  const [header, chips, pager, pinned, rows] = nodes;
  const nested = rows.appendChild(document.createElement('div'));
  nested.className = 'zg-header';
  nested.style.height = '1234px';
  let seed = 314159;
  const next = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  for (let mask = 0; mask < 256; ++mask) {
    const sizes = [next() % 96, 43 + 34 * (next() % 5), 56 + (next() % 160)];
    for (let i = 0; i < sizes.length; ++i) nodes[i].style.height = sizes[i] + 'px';
    chips.style.display = mask & 16 ? 'none' : '';
    const visible = nodes.filter((node, index) => node === rows || mask & (1 << index));
    viewport.replaceChildren(...(mask & 32 ? visible.reverse() : visible));
    layoutViewportTop(viewport);
    let end = 0;
    for (const [i, node] of [header, chips, pager, pinned, rows].entries()) {
      if (!node.parentNode) continue;
      if (node !== header) expect(node.style.top).toBe(end + 'px');
      if (!node.style.display) end += sizes[i] ?? 0;
    }
  }
});

it('ignores non-integral pages so invalid initial input cannot break the filtered view', () => {
  const host = document.createElement('div');
  const grid = new Zengrid(host, {
    rowCount: 2, colCount: 1, colWidth: 100, rowHeight: 30, autoRender: false,
    columns: [{ field: 'item', header: 'Item', filterable: true }],
    pagination: { enabled: true, pageSize: 1 },
  });
  try {
    grid.setData([['A'], ['B']]);
    grid.render();
    grid.sort.apply([{ column: 0, direction: 'desc' }]);
    grid.filter.set(0, 'notEquals', 'C');
    for (const page of [-1, 2, Infinity, 0.5, NaN]) {
      grid.pagination.goTo(page);
      expect(grid.pagination.getCurrentPage()).toBe(0);
      expect(grid.rows.toSourceIndex(0)).toBe(1);
    }
  } finally {
    grid.destroy();
  }
});
