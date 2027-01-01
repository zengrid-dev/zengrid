import { ElementRef, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { GridOptions, Zengrid } from '@zengrid/core';
import { ZenGridComponent } from '../components/zen-grid.component';

function setup() {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(ZenGridComponent);
  const wrapper = fixture.componentInstance;
  const container = document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
  fixture.nativeElement.appendChild(container);
  const extensions = signal<readonly ((grid: Zengrid) => unknown)[]>([]);
  const rowStyleProvider = signal<GridOptions['rowStyleProvider']>(undefined);
  const colPinProvider = signal<GridOptions['colPinProvider']>(undefined);
  // ts-jest cannot compile Angular signal queries or bind signal inputs.
  Object.assign(wrapper, {
    gridContainerRef: signal(new ElementRef(container)),
    columnChildren: signal([]),
    columns: signal([{ field: 'id', header: 'ID', sortable: true }]),
    extensions,
    rowStyleProvider,
    colPinProvider,
  });
  wrapper.data.set([['A'], ['B'], ['C']]);
  return { fixture, wrapper, extensions, rowStyleProvider, colPinProvider, container };
}

it('attaches to the rendered grid and updates extensions before a simultaneous data replacement', () => {
  const { fixture, wrapper, extensions } = setup();
  const log: string[] = [];
  const attach = (grid: Zengrid) => {
    log.push('attach ' + grid.getData(0, 0));
    return { detach: () => log.push('detach ' + grid.getData(0, 0)) };
  };
  extensions.set([attach]);
  fixture.detectChanges();
  expect(log).toEqual(['attach A']);
  extensions.set([attach]);
  fixture.detectChanges();
  expect(log).toEqual(['attach A']);
  extensions.set([
    (grid) => {
      log.push('replace ' + grid.getData(0, 0));
      return { destroy: () => log.push('destroy ' + grid.getData(0, 0)) };
    },
  ]);
  wrapper.data.set([['D']]);
  fixture.detectChanges();
  fixture.destroy();
  expect(log).toEqual(['attach A', 'detach A', 'replace A', 'destroy D']);
  expect(wrapper.gridInstance).toBeNull();
});

it('renders and replaces providers with sorted and filtered source rows', () => {
  const { fixture, wrapper, rowStyleProvider, colPinProvider, container, extensions } = setup();
  const detach = jest.fn();
  extensions.set([() => ({ detach })]);
  rowStyleProvider.set({ getRowStyle: () => ({ classes: ['premium-row'] }) });
  fixture.detectChanges();
  const grid = wrapper.gridInstance!;
  expect(container.querySelector('.zg-cell.premium-row')).toBeTruthy();
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'A');
  grid.selection.selectCell(2, 0);
  fixture.detectChanges();
  rowStyleProvider.set(undefined);
  fixture.detectChanges();
  expect(wrapper.gridInstance).toBe(grid);
  expect(container.querySelector('.premium-row')).toBeNull();
  colPinProvider.set({ getPinned: () => ({ left: [0], right: [] }) });
  fixture.detectChanges();
  const next = wrapper.gridInstance!;
  expect(next).not.toBe(grid);
  expect(next.rows.getDisplayedRowCount()).toBe(2);
  expect(next.rows.toSourceIndex(0)).toBe(2);
  expect(next.selection.isSelected(2, 0)).toBe(true);
  expect(detach).toHaveBeenCalledTimes(1);
  fixture.destroy();
  expect(detach).toHaveBeenCalledTimes(2);
});

it('installs a replacement manager only on the new grid when pinning also changes', () => {
  const { fixture, wrapper, colPinProvider, extensions } = setup();
  fixture.detectChanges();
  const before = wrapper.gridInstance;
  const detach = jest.fn();
  const updated = jest.fn();
  const attach = jest.fn((grid: Zengrid) => {
    const off = grid.onDataReplace(updated);
    return () => {
      off();
      detach();
    };
  });
  wrapper.data.set([['D']]);
  extensions.set([attach]);
  colPinProvider.set({ getPinned: () => ({ left: [0], right: [] }) });
  fixture.detectChanges();
  expect(wrapper.gridInstance).not.toBe(before);
  expect(attach).toHaveBeenCalledTimes(1);
  expect(attach).toHaveBeenCalledWith(wrapper.gridInstance);
  expect(wrapper.gridInstance?.getData(0, 0)).toBe('D');
  expect(updated).not.toHaveBeenCalled();
  fixture.destroy();
  expect(detach).toHaveBeenCalledTimes(1);
});

it('applies the initial sort and filter before extensions observe the rendered rows', () => {
  const { fixture, wrapper, extensions } = setup();
  const firstRows: number[] = [];
  wrapper.sortState.set([{ column: 0, direction: 'desc' }]);
  wrapper.filterState.set([{ column: 0, conditions: [{ operator: 'notEquals', value: 'B' }] }]);
  wrapper.selection.set([{ startRow: 2, endRow: 2, startCol: 0, endCol: 0 }]);
  extensions.set([
    (grid) => {
      firstRows.push(grid.rows.toSourceIndex(0));
    },
  ]);
  fixture.detectChanges();
  const grid = wrapper.gridInstance!;
  expect(firstRows).toEqual([2]);
  expect(grid.rows.getDisplayedRowCount()).toBe(2);
  expect(grid.selection.isSelected(2, 0)).toBe(true);
  expect(grid.selection.isSelected(0, 0)).toBe(false);
  const sort = jest.spyOn(grid.sort, 'setState');
  const filter = jest.spyOn(grid.filter, 'setState');
  fixture.detectChanges();
  expect(sort).not.toHaveBeenCalled();
  expect(filter).not.toHaveBeenCalled();
  wrapper.filterState.set([]);
  wrapper.sortState.set([]);
  fixture.detectChanges();
  expect(grid.rows.getDisplayedRowCount()).toBe(3);
  expect(grid.rows.toSourceIndex(0)).toBe(0);
  expect(sort).toHaveBeenCalledTimes(1);
  expect(filter).toHaveBeenCalledTimes(1);
  fixture.destroy();
});

it('honors the initial zero-based page after sorting and filtering', () => {
  const { fixture, wrapper } = setup();
  Object.assign(wrapper, { pagination: signal({ enabled: true, pageSize: 1 }) });
  wrapper.sortState.set([{ column: 0, direction: 'desc' }]);
  wrapper.filterState.set([{ column: 0, conditions: [{ operator: 'notEquals', value: 'B' }] }]);
  wrapper.currentPage.set(1);
  fixture.detectChanges();
  expect(wrapper.getCurrentPage()).toBe(1);
  expect(wrapper.rowsApi!.toSourceIndex(0)).toBe(0);
  wrapper.currentPage.set(0);
  fixture.detectChanges();
  expect(wrapper.rowsApi!.toSourceIndex(0)).toBe(2);
  fixture.destroy();
});

it('replaces and removes declarative plugins without replacing the grid', () => {
  const { fixture, wrapper } = setup();
  const log: string[] = [];
  function plugin(id: string): import('@zengrid/core').GridPlugin {
    return {
      name: 'orders',
      phase: 50,
      setup(_store, api) {
        api.register('orders', { read: () => id });
        log.push(id);
        return { teardown: [() => log.push('-' + id)] };
      },
    };
  }
  const plugins = signal([plugin('one')]);
  Object.assign(wrapper, { plugins });
  fixture.detectChanges();
  const grid = wrapper.gridInstance!;
  plugins.set([plugin('two')]);
  fixture.detectChanges();
  expect(grid.getGridApi().getMethod('orders', 'read')?.()).toBe('two');
  plugins.set([]);
  fixture.detectChanges();
  expect(grid.getPluginHost().has('orders')).toBe(false);
  expect(wrapper.gridInstance).toBe(grid);
  fixture.destroy();
  expect(log).toEqual(['one', '-one', 'two', '-two']);
});

it('preserves undo for structural changes but drops stale coordinates on simultaneous replacement', () => {
  const { fixture, wrapper, colPinProvider } = setup();
  const columns = signal([{ field: 'id', header: 'ID', sortable: true, editable: true, editor: 'text' }]);
  Object.assign(wrapper, { columns });
  fixture.detectChanges();
  const grid = wrapper.gridInstance!;
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'A');
  grid.selection.selectCell(2, 0);
  grid.editing.startEdit({ row: 0, col: 0 }, 'Z');
  grid.editing.commitEdit();
  expect(grid.undoRedo.canUndo()).toBe(true);
  colPinProvider.set({ getPinned: () => ({ left: [0], right: [] }) });
  fixture.detectChanges();
  const next = wrapper.gridInstance!;
  expect(next.undoRedo.canUndo()).toBe(true);
  next.undoRedo.undo();
  expect(next.getData(2, 0)).toBe('C');
  columns.set([{ field: 'sku', header: 'SKU', sortable: true, editable: false, editor: 'text' }]);
  colPinProvider.set(undefined);
  wrapper.data.set([['D']]);
  fixture.detectChanges();
  expect(wrapper.gridInstance!.selection.getRanges()).toEqual([]);
  expect(wrapper.gridInstance!.undoRedo.canRedo()).toBe(false);
  expect(wrapper.gridInstance!.getData(0, 0)).toBe('D');
  fixture.destroy();
});

it('installs keyboard and paging when enabled after mounting', () => {
  const { fixture, wrapper } = setup();
  const enableKeyboardNavigation = signal(false);
  const pagination = signal({ enabled: false, pageSize: 1 });
  Object.assign(wrapper, { enableKeyboardNavigation, pagination });
  fixture.detectChanges();
  enableKeyboardNavigation.set(true);
  pagination.set({ enabled: true, pageSize: 1 });
  fixture.detectChanges();
  expect(wrapper.gridInstance!.getPluginHost().has('keyboard')).toBe(true);
  expect(wrapper.gridInstance!.rows.getDisplayedRowCount()).toBe(1);
  fixture.destroy();
});

it('repaints a replacement dataset even if the sorted and filtered indices stay equal', () => {
  const { fixture, wrapper, container } = setup();
  wrapper.sortState.set([{ column: 0, direction: 'desc' }]);
  wrapper.filterState.set([{ column: 0, conditions: [{ operator: 'notEquals', value: 'A' }] }]);
  fixture.detectChanges();
  wrapper.data.set([['A'], ['B'], ['D']]);
  fixture.detectChanges();
  expect(container.querySelector('.zg-cell[data-row="0"][data-col="0"]')?.textContent).toBe('D');
  fixture.destroy();
});
