import { ElementRef, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ColumnDef } from '@zengrid/core';
import { ZenColumnComponent } from '../components/zen-column.component';
import { ZenGridComponent } from '../components/zen-grid.component';

function column(field: string, sourceIndex: number | null, valueGetter?: ColumnDef['valueGetter']) {
  const component = TestBed.createComponent(ZenColumnComponent).componentInstance;
  Object.assign(component, {
    field: signal(field),
    header: signal(field),
    sourceIndex: signal(sourceIndex),
    valueGetter: signal(valueGetter),
  });
  return component;
}

it('maps projected Angular columns and updates Quick Filter after a staged edit', () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(ZenGridComponent);
  const wrapper = fixture.componentInstance;
  const container = document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
  fixture.nativeElement.appendChild(container);
  // ts-jest does not compile Angular signal queries. Supply their resolved values.
  Object.assign(wrapper, {
    gridContainerRef: signal(new ElementRef(container)),
    columnChildren: signal([
      column('id', 1),
      column('double', null, ({ getValue }) => 2 * Number(getValue('amount'))),
      column('amount', 0),
    ]),
  });
  wrapper.data.set([
    [10, 'A'],
    [20, 'B'],
  ]);
  fixture.detectChanges();

  const grid = wrapper.gridInstance!;
  expect(grid.rows.getDisplayedRow(0)).toEqual(['A', 20, 10]);
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  wrapper.filterApi!.setQuick('198', [1]);
  expect(wrapper.rowsApi!.getDisplayedRowCount()).toBe(0);
  grid.mutations.proposeCell(
    { sourceRow: 0, col: 2, value: 99 },
    { origin: 'human', actor: 'test', autoAccept: true }
  );
  expect(wrapper.rowsApi!.getDisplayedRowData(0)).toEqual({ id: 'A', double: 198, amount: 99 });
  expect(wrapper.data()[0]).toEqual([10, 'A']);
  grid.mutations.undo();
  expect(wrapper.rowsApi!.getDisplayedRowCount()).toBe(0);

  wrapper.data.set([
    [40, 'C'],
    [99, 'D'],
  ]);
  fixture.detectChanges();
  expect(wrapper.rowsApi!.getDisplayedRowCount()).toBe(1);
  expect(wrapper.rowsApi!.getDisplayedRow(0)).toEqual(['D', 198, 99]);
});
