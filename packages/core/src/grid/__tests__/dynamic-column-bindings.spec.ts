import type { ColumnDef } from '../../types';
import { Zengrid } from '../grid-core';

const id: ColumnDef = { field: 'id', header: 'ID', width: 90 };
const amount: ColumnDef = { field: 'amount', header: 'Amount', width: 105 };
const double: ColumnDef = {
  field: 'double',
  header: 'Double',
  width: 130,
  valueGetter: ({ getValue }) => Number(getValue('amount')) * 2,
};

describe('live column bindings', () => {
  let host: HTMLElement;
  let grid: Zengrid;
  const onWidthsChange = jest.fn();
  beforeEach(() => {
    host = document.createElement('div');
    Object.defineProperties(host, { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
    document.body.appendChild(host);
    grid = new Zengrid(host, {
      columns: [id, amount],
      rowCount: 3,
      colCount: 2,
      rowHeight: 30,
      colWidth: 100,
      columnResize: { skipHeaderOnAutoSize: true, autoFitPadding: 0 },
      onColumnWidthsChange: onWidthsChange,
    });
    grid.setData([
      ['A', 100],
      ['B', 200],
      ['C', 300],
    ]);
    Object.defineProperties(grid.getScrollElement()!, {
      clientWidth: { value: 600, configurable: true },
      clientHeight: { value: 400, configurable: true },
    });
    grid.sort.apply([{ column: 0, direction: 'desc' }]);
    grid.filter.set(0, 'notEquals', 'B');
  });
  afterEach(() => {
    grid.destroy();
    host.remove();
    onWidthsChange.mockClear();
    jest.restoreAllMocks();
  });

  it('inserts and removes a computed column while retaining the live model and existing rows', () => {
    const model = grid.columns.getModel()!;
    const subscribers = model.getGlobalSubscriberCount();
    const fields = () => grid.columns.getState().map((c) => c.field);
    const headers = () =>
      Array.from(
        host.querySelectorAll('.zg-header-cells [data-column-id]'),
        (el) => el.textContent
      );
    grid.updateOptions({ columns: [id, double, amount] });
    expect(grid.columns.getModel()).toBe(model);
    expect(fields()).toEqual(['id', 'double', 'amount']);
    expect(headers()).toEqual(['ID', 'Double', 'Amount']);
    expect(host.querySelectorAll('.zg-header-cells .zg-resize-handle')).toHaveLength(3);
    expect(grid.getDimensions().width).toBe(325);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['C', 600, 300]);
    expect(grid.rows.getDisplayedRow(1)).toEqual(['A', 200, 100]);
    grid.updateOptions({ columns: [id, amount] });
    expect(headers()).toEqual(['ID', 'Amount']);
    expect(host.querySelectorAll('.zg-header-cells .zg-resize-handle')).toHaveLength(2);
    expect(model.getColumnByField('double')).toBeUndefined();
    expect(grid.getDimensions().width).toBe(195);
    expect(model.getGlobalSubscriberCount()).toBe(subscribers);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['C', 300]);
    expect(grid.rows.getDisplayedRowCount()).toBe(2);
  });

  it('measures the visible field after reordering columns', () => {
    const [first, second] = grid.columns.getState();
    grid.columns.applyState([
      { ...first, order: 1 },
      { ...second, order: 0 },
    ]);
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.textContent === '300' ? 270 : 60;
    });
    grid.columns.autoFit(0);
    expect(grid.columns.getModel()?.getColumnByField('amount')?.actualWidth).toBe(270);
    expect(grid.columns.getModel()?.getColumnByField('id')?.actualWidth).toBe(90);
    expect(host.querySelectorAll('.zg-header-cells .zg-resize-handle')).toHaveLength(2);
  });

  it('keeps a single layout notification and live header through repeated schema changes', () => {
    const model = grid.columns.getModel()!;
    const subscribers = model.getGlobalSubscriberCount();
    const error = jest.spyOn(console, 'error');
    const onBatchChange = jest.fn();
    const onChange = jest.fn();
    const unsubscribe = model.subscribeAll({ onBatchChange, onChange });
    let seed = 1456;
    for (let i = 1; i <= 32; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const width = 50 + (seed % 160);
      const columns = [id, { ...amount, width }];
      if (seed & 4) columns.splice(1, 0, double);
      grid.updateOptions({ columns });
      expect(onBatchChange).toHaveBeenCalledTimes(i);
      expect(model.getGlobalSubscriberCount()).toBe(subscribers + 1);
      expect(grid.getDimensions().width).toBe(90 + width + (seed & 4 ? 130 : 0));
      expect(grid.rows.getDisplayedRow(0)).toEqual(seed & 4 ? ['C', 600, 300] : ['C', 300]);
      expect(host.querySelectorAll('.zg-header-cells .zg-resize-handle')).toHaveLength(
        columns.length
      );
    }
    unsubscribe();
    expect(model.getGlobalSubscriberCount()).toBe(subscribers);
    expect(onChange).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('rebinds the layout when the last column disappears and comes back', () => {
    grid.updateOptions({ columns: [] });
    expect(grid.columns.getState()).toEqual([]);
    expect(host.querySelectorAll('.zg-header-cells [data-column-id]')).toHaveLength(0);
    expect(grid.getDimensions().width).toBe(0);
    grid.updateOptions({ columns: [id, double, amount] });
    expect(grid.getDimensions().width).toBe(325);
    expect(host.querySelectorAll('.zg-header-cells .zg-resize-handle')).toHaveLength(3);
  });

  it('updates the viewport once for mixed width and visibility and reports only visible widths', () => {
    const [first, second] = grid.columns.getState();
    const exec = jest.spyOn(grid.getStore(), 'exec');
    grid.columns.applyState([
      { ...first, width: 160 },
      { ...second, visible: false },
    ]);
    expect(exec.mock.calls.filter(([key]) => key === 'rendering:updateScroller')).toHaveLength(1);
    expect(grid.getDimensions().width).toBe(160);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['C']);
    grid.columns.resize(0, 170);
    expect(onWidthsChange).toHaveBeenLastCalledWith([170]);
  });

  it('releases the auto-fit measurement node when the grid is destroyed', () => {
    const baseline = document.body.childElementCount;
    const model = grid.columns.getModel()!;
    const columnId = model.getColumnByField('id')!.id;
    grid.columns.autoFit(0);
    grid.destroy();
    expect(document.body.childElementCount).toBe(baseline);
    expect(model.getGlobalSubscriberCount()).toBe(0);
    expect(model.getCount()).toBe(0);
    expect(model.getConstraints(columnId)).toBeUndefined();
  });

  it('retains the last valid viewport for a temporarily hidden scroll container', () => {
    const viewport = grid.getScrollElement()!;
    Object.defineProperties(viewport, { clientWidth: { value: 0 }, clientHeight: { value: 0 } });
    const scroller = grid.getGridApi().getMethod('rendering', 'getScroller')!();
    const size = [scroller.viewportWidth, scroller.viewportHeight];
    expect(() => grid.updateOptions({ columns: [id, amount] })).not.toThrow();
    expect([scroller.viewportWidth, scroller.viewportHeight]).toEqual(size);
  });
});
