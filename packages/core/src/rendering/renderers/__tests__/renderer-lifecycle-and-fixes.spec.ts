import { CellPool } from '../../cell-pool';
import { CellPositioner } from '../../cell-positioner';
import { RendererCache } from '../../cache';
import { PinnedRowsRenderer } from '../../row-pin/pinned-rows-renderer';
import { RendererRegistry } from '../renderer-registry';
import { ButtonRenderer } from '../button/button-renderer';
import { LinkRenderer } from '../link/link-renderer';
import { SelectRenderer } from '../select/select-renderer';
import { ChipRenderer } from '../chip/chip-renderer';
import { ProgressBarRenderer } from '../progress-bar/progress-bar-renderer';
import { DateRangeRenderer } from '../date-range/date-range-renderer';
import { DatePickerRenderer } from '../datetime/date-picker/date-picker-renderer';
import { DateTimePickerRenderer } from '../datetime/datetime-picker/datetime-picker-renderer';
import { TimePickerRenderer } from '../datetime/time-picker/time-picker-renderer';
import { DateTimeRenderer } from '../datetime/datetime-renderer';
import { NumberRenderer } from '../number/number-renderer';
import { ImageRenderer } from '../image/image-renderer';
import { AdvancedCellRenderer } from '../advanced-cell/advanced-cell-renderer';
import { DropdownRenderer } from '../dropdown/dropdown-renderer';
import { IconHeaderRenderer } from '../../headers/renderers/icon-header-renderer';
import { TextHeaderRenderer } from '../../headers/renderers/text-header-renderer';
import type { CellRenderer, RenderParams } from '../renderer.interface';

function makeParams(overrides: Partial<RenderParams> = {}): RenderParams {
  return {
    cell: { row: 0, col: 0 },
    position: { x: 0, y: 0, width: 120, height: 32 },
    value: null,
    column: { field: 'test', header: 'Test' },
    rowData: {},
    isSelected: false,
    isActive: false,
    isEditing: false,
    ...overrides,
  };
}

function makeMockScroller(rowCount = 10, colCount = 3) {
  return {
    rowCount,
    colCount,
    getCellPosition: (row: number, col: number) => ({
      x: col * 100,
      y: row * 30,
      width: 100,
      height: 30,
    }),
    getRowHeight: () => 30,
    getTotalWidth: () => colCount * 100,
    getTotalHeight: () => rowCount * 30,
    calculateVisibleRange: () => ({ startRow: 0, endRow: rowCount, startCol: 0, endCol: colCount }),
  } as any;
}

describe('Renderer lifecycle & cacheable flags', () => {
  it('marks all 9 remaining interactive renderers as cacheable = false', () => {
    const renderers: CellRenderer[] = [
      new ButtonRenderer({ label: 'Go' }),
      new LinkRenderer(),
      new SelectRenderer({ options: [{ label: 'A', value: 'a' }] }),
      new ChipRenderer(),
      new ProgressBarRenderer(),
      new DateRangeRenderer(),
      new DatePickerRenderer(),
      new DateTimePickerRenderer(),
      new TimePickerRenderer(),
    ];
    for (const r of renderers) {
      expect(r.cacheable).toBe(false);
    }
  });

  it('CellPool calls onRelease before resetting elements on release() and clear()', () => {
    const container = document.createElement('div');
    const released: Array<{ key: string; hadChild: boolean }> = [];
    const pool = new CellPool({
      container,
      initialSize: 0,
      onRelease: (el: HTMLElement, key: string) => {
        released.push({ key, hadChild: el.childNodes.length > 0 });
      },
    } as any);

    const el1 = pool.acquire('0-0');
    el1.appendChild(document.createElement('span'));
    pool.release('0-0');

    const el2 = pool.acquire('0-1');
    el2.appendChild(document.createElement('span'));
    pool.clear();

    expect(released).toEqual([
      { key: '0-0', hadChild: true },
      { key: '0-1', hadChild: true },
    ]);
  });

  it('CellPositioner calls renderer.destroy() on scroll out, refresh shrink, and destroy()', () => {
    const container = document.createElement('div');
    const destroyed: string[] = [];
    const trackingRenderer: CellRenderer = {
      render(el, params) {
        el.dataset['id'] = `${params.cell.row}-${params.cell.col}`;
        el.textContent = el.dataset['id'];
      },
      update(el, params) {
        el.dataset['id'] = `${params.cell.row}-${params.cell.col}`;
        el.textContent = el.dataset['id'];
      },
      destroy(el) {
        destroyed.push(el.dataset['id'] ?? 'unknown');
        el.textContent = '';
      },
    };

    const registry = new RendererRegistry();
    registry.register('track', trackingRenderer);
    let range = { startRow: 0, endRow: 3, startCol: 0, endCol: 1 };
    const scroller = makeMockScroller(4, 2);
    scroller.calculateVisibleRange = () => range;
    const pool = new CellPool({ container, initialSize: 0 });
    const positioner = new CellPositioner({
      scroller,
      pool,
      registry,
      getData: (r, c) => `${r},${c}`,
      getColumn: () => ({ field: 'f', header: 'F', renderer: 'track' }),
    });

    positioner.renderVisibleCells(0, 0);
    expect(destroyed).toEqual([]);

    // Scroll out rows 0 and 1
    range = { startRow: 2, endRow: 4, startCol: 0, endCol: 1 };
    positioner.renderVisibleCells(60, 0);
    expect(destroyed.sort()).toEqual(['0-0', '1-0']);

    // Shrink row count and refresh -> row 3 dropped
    scroller.rowCount = 3;
    positioner.refresh();
    expect(destroyed.sort()).toEqual(['0-0', '1-0', '3-0']);

    // Destroy positioner -> remaining row 2 destroyed
    positioner.destroy();
    expect(destroyed.sort()).toEqual(['0-0', '1-0', '2-0', '3-0']);
  });

  it('CellPositioner calls prevRenderer.destroy() when re-rendering a cell with same renderer', () => {
    const container = document.createElement('div');
    let destroyCount = 0;
    const trackingRenderer: CellRenderer = {
      render(el, params) {
        el.textContent = String(params.value);
      },
      update(el, params) {
        el.textContent = String(params.value);
      },
      destroy(el) {
        destroyCount++;
        el.textContent = '';
      },
    };

    const registry = new RendererRegistry();
    registry.register('track', trackingRenderer);
    const pool = new CellPool({ container, initialSize: 0 });
    const positioner = new CellPositioner({
      scroller: makeMockScroller(1, 1),
      pool,
      registry,
      getData: () => 'v',
      getColumn: () => ({ field: 'f', header: 'F', renderer: 'track' }),
    });

    positioner.renderVisibleCells(0, 0);
    positioner.clearRenderedCells();
    positioner.renderVisibleCells(0, 0);

    expect(destroyCount).toBe(1);
    positioner.destroy();
  });

  it('PinnedRowsRenderer calls renderer.destroy() on re-render and destroy()', () => {
    const topBand = document.createElement('div');
    const bottomBand = document.createElement('div');
    let destroyCount = 0;
    const trackingRenderer: CellRenderer = {
      render(el, params) {
        el.textContent = String(params.value);
      },
      update(el, params) {
        el.textContent = String(params.value);
      },
      destroy() {
        destroyCount++;
      },
    };

    const registry = new RendererRegistry();
    registry.register('track', trackingRenderer);
    const pinned = new PinnedRowsRenderer({
      topBand,
      bottomBand,
      scroller: makeMockScroller(5, 2),
      registry,
      getData: (r, c) => `${r}-${c}`,
      getColumn: () => ({ field: 'f', header: 'F', renderer: 'track' }),
    });

    pinned.setLayout([0], [4]);
    pinned.render({ startRow: 0, endRow: 5, startCol: 0, endCol: 2 }, 0);
    expect(destroyCount).toBe(0);

    pinned.render({ startRow: 0, endRow: 5, startCol: 0, endCol: 2 }, 10);
    expect(destroyCount).toBe(4);

    pinned.destroy();
    expect(destroyCount).toBe(8);
  });

  it('RendererCache.generateKey distinguishes null, undefined, empty string, and colon-state values', () => {
    const kNull = RendererCache.generateKey(0, 0, null, 'text');
    const kUndef = RendererCache.generateKey(0, 0, undefined, 'text');
    const kEmpty = RendererCache.generateKey(0, 0, '', 'text');
    expect(kNull).not.toBe(kUndef);
    expect(kNull).not.toBe(kEmpty);
    expect(kUndef).not.toBe(kEmpty);

    const kColonNoState = RendererCache.generateKey(0, 0, 'foo:s', 'text', {});
    const kFooSelected = RendererCache.generateKey(0, 0, 'foo', 'text', { isSelected: true });
    expect(kColonNoState).not.toBe(kFooSelected);
  });
});

describe('Interactive renderers refresh params in update()', () => {
  it('LinkRenderer uses updated params and url in onClick after update()', () => {
    const onClick = jest.fn(() => false);
    const renderer = new LinkRenderer({ onClick });
    const el = document.createElement('div');
    renderer.render(el, makeParams({ cell: { row: 0, col: 0 }, value: 'https://old.example' }));
    renderer.update(el, makeParams({ cell: { row: 5, col: 2 }, value: 'https://new.example' }));

    el.querySelector('a')!.click();
    expect(onClick).toHaveBeenCalledWith(
      'https://new.example',
      expect.objectContaining({ cell: { row: 5, col: 2 } })
    );
  });

  it('ProgressBarRenderer uses updated params and value in onClick after update()', () => {
    const onClick = jest.fn();
    const renderer = new ProgressBarRenderer({ onClick });
    const el = document.createElement('div');
    renderer.render(el, makeParams({ cell: { row: 0, col: 0 }, value: 20 }));
    renderer.update(el, makeParams({ cell: { row: 3, col: 1 }, value: 75 }));

    (el.querySelector('.zg-progress-bar-container') as HTMLElement).click();
    expect(onClick).toHaveBeenCalledWith(75, expect.objectContaining({ cell: { row: 3, col: 1 } }));
  });

  it('DateRangeRenderer uses updated params and range in onClick after update()', () => {
    const onClick = jest.fn();
    const renderer = new DateRangeRenderer({ onClick });
    const el = document.createElement('div');
    const r1 = { start: new Date('2025-01-01'), end: new Date('2025-01-05') };
    const r2 = { start: new Date('2025-02-01'), end: new Date('2025-02-10') };
    renderer.render(el, makeParams({ cell: { row: 0, col: 0 }, value: r1 }));
    renderer.update(el, makeParams({ cell: { row: 4, col: 0 }, value: r2 }));

    (el.querySelector('.zg-date-range-wrapper') as HTMLElement).click();
    expect(onClick).toHaveBeenCalledWith(
      expect.objectContaining({ start: r2.start, end: r2.end }),
      expect.objectContaining({ cell: { row: 4, col: 0 } })
    );
  });
});

describe('Broken renderers fixes', () => {
  it('TimePickerRenderer handles popup input changes, min/max constraints, update sync, and destroy', () => {
    const onChange = jest.fn();
    const renderer = new TimePickerRenderer({
      format: '24h',
      showSeconds: true,
      minTime: '08:00',
      maxTime: '18:00',
      onChange,
    });
    const el = document.createElement('div');
    renderer.render(el, makeParams({ value: '09:30:15' }));

    const popup = document.body.querySelector('.zg-time-picker-popup') as HTMLElement;
    expect(popup).not.toBeNull();
    const inputs = popup.querySelectorAll('input');
    expect(inputs.length).toBe(3);

    // Valid time change triggers onChange and updates trigger text
    inputs[0].value = '14';
    inputs[1].value = '45';
    inputs[2].value = '10';
    inputs[0].dispatchEvent(new Event('change'));
    expect(onChange).toHaveBeenCalledWith(
      { hours: 14, minutes: 45, seconds: 10 },
      expect.anything()
    );
    expect(el.querySelector('.zg-datetime-trigger-text')?.textContent).toBe('14:45:10');

    // Out-of-range time is rejected by minTime/maxTime
    onChange.mockClear();
    inputs[0].value = '22';
    inputs[0].dispatchEvent(new Event('change'));
    expect(onChange).not.toHaveBeenCalled();

    // update() syncs input values
    renderer.update(el, makeParams({ value: '10:05:20' }));
    expect(inputs[0].value).toBe('10');
    expect(inputs[1].value).toBe('05');
    expect(inputs[2].value).toBe('20');

    renderer.destroy(el);
    expect(document.body.contains(popup)).toBe(false);
  });

  it('IconHeaderRenderer.destroy does not clone or replace the element in the DOM', () => {
    const parent = document.createElement('div');
    const el = document.createElement('div');
    parent.appendChild(el);

    const onClick = jest.fn();
    const renderer = new IconHeaderRenderer();
    renderer.render(el, {
      columnIndex: 0,
      column: { field: 'a', header: '' },
      config: {
        text: '',
        type: 'icon',
        interactive: true,
        leadingIcon: { content: '★', position: 'leading' },
        onClick,
      },
      width: 40,
      height: 32,
    });

    renderer.destroy(el);
    expect(parent.firstChild).toBe(el);
    expect(el.innerHTML).toBe('');
    el.click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('TextHeaderRenderer.update preserves extra classes when className is set', () => {
    const renderer = new TextHeaderRenderer();
    const el = document.createElement('div');
    renderer.render(el, {
      columnIndex: 0,
      column: { field: 'a', header: 'A' },
      config: { text: 'A', type: 'text', interactive: false, className: 'custom-one' },
      width: 100,
      height: 32,
    });
    el.classList.add('zg-header-sortable', 'hovered');

    renderer.update(el, {
      columnIndex: 0,
      column: { field: 'a', header: 'A' },
      config: { text: 'A2', type: 'text', interactive: false, className: 'custom-two' },
      width: 120,
      height: 32,
    });

    expect(el.classList.contains('zg-header-sortable')).toBe(true);
    expect(el.classList.contains('hovered')).toBe(true);
    expect(el.classList.contains('custom-one')).toBe(false);
    expect(el.classList.contains('custom-two')).toBe(true);
  });

  it('AdvancedCellRenderer.destroy preserves positioning styles', () => {
    const renderer = new AdvancedCellRenderer({
      elements: [{ type: 'text', getValue: (p) => p.value }],
    });
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.left = '120px';
    el.style.top = '60px';
    el.style.width = '200px';
    el.style.height = '32px';

    renderer.render(el, makeParams({ value: 'hello' }));
    renderer.destroy(el);

    expect(el.style.left).toBe('120px');
    expect(el.style.top).toBe('60px');
    expect(el.style.width).toBe('200px');
    expect(el.style.height).toBe('32px');
    expect(el.style.display).toBe('');
  });

  it('DateTimeRenderer preserves date formats containing spaces and respects showSeconds', () => {
    const renderer = new DateTimeRenderer({
      dateFormat: 'DD MMM YYYY',
      timeFormat: '24h',
      showSeconds: true,
    });
    const el = document.createElement('div');
    renderer.render(el, makeParams({ value: new Date(2025, 2, 15, 14, 5, 9) }));
    expect(el.textContent).toBe('15 Mar 2025 14:05:09');
  });

  it('NumberRenderer renders null, undefined, and blank strings as empty instead of 0', () => {
    const renderer = new NumberRenderer();
    const el = document.createElement('div');
    renderer.render(el, makeParams({ value: null }));
    expect(el.textContent).toBe('');

    renderer.update(el, makeParams({ value: undefined }));
    expect(el.textContent).toBe('');

    renderer.update(el, makeParams({ value: '' }));
    expect(el.textContent).toBe('');

    renderer.update(el, makeParams({ value: '   ' }));
    expect(el.textContent).toBe('');

    renderer.update(el, makeParams({ value: 0 }));
    expect(el.textContent).toBe('0');
  });

  it('ImageRenderer does not loop infinitely when relative fallbackSrc fails', () => {
    const renderer = new ImageRenderer({ fallbackSrc: '/images/fallback.png' });
    const el = document.createElement('div');
    renderer.render(el, makeParams({ value: 'https://example.com/broken.png' }));

    const img = el.querySelector('img') as HTMLImageElement;
    // First error switches to fallback
    img.dispatchEvent(new Event('error'));
    expect(img.getAttribute('src')).toBe('/images/fallback.png');
    expect(img.style.display).toBe('');

    // Second error hides instead of re-assigning fallbackSrc forever
    img.dispatchEvent(new Event('error'));
    expect(img.style.display).toBe('none');
  });

  it('DropdownRenderer does not mutate params.value and supports non-JSON values & updated params', () => {
    const onChange = jest.fn();
    const big = BigInt(42);
    const other = BigInt(99);
    const renderer = new DropdownRenderer({
      multiSelect: true,
      multiSelectDisplay: 'list',
      placeholder: 'Pick items',
      options: [
        { label: 'Forty-Two', value: big },
        { label: 'Ninety-Nine', value: other },
      ],
      onChange,
    });

    const el = document.createElement('div');
    const original = [big];
    renderer.render(el, makeParams({ cell: { row: 0, col: 0 }, value: original }));

    const updatedValue = [big];
    renderer.update(el, makeParams({ cell: { row: 2, col: 1 }, value: updatedValue }));

    const container = el.querySelector('.zg-dropdown-wrapper') as HTMLElement;
    const trigger = el.querySelector('.zg-dropdown-trigger') as HTMLElement;
    trigger.click();

    const options = document.body.querySelectorAll('.zg-dropdown-option');
    expect(options.length).toBe(2);
    (options[1] as HTMLElement).click();

    expect(updatedValue).toEqual([big]); // NOT mutated
    expect(original).toEqual([big]); // NOT mutated
    expect(onChange).toHaveBeenCalledWith(
      [big, other],
      expect.objectContaining({ cell: { row: 2, col: 1 } })
    );
    expect(trigger.textContent).toContain('Forty-Two, Ninety-Nine');

    renderer.destroy(el);
    expect(document.body.contains(container)).toBe(false);
  });
});
