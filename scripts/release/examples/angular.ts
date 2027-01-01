import '@angular/compiler';
import { Component, signal, ViewChild } from '@angular/core';
import { bootstrapApplication, provideClientHydration } from '@angular/platform-browser';
import { ZenGridComponent, type ColumnDef } from '@zengrid/angular';

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [ZenGridComponent],
  template: `<zen-grid
    style="height: 320px"
    [columns]="columns"
    [data]="rows()"
    [extensions]="extensions"
    [sortState]="sort"
    [filterState]="filters"
  />`,
})
export class Orders {
  @ViewChild(ZenGridComponent) wrapper!: ZenGridComponent;
  rows = signal([
    ['A', 'one'],
    ['B', 'two'],
    ['C', 'three'],
  ]);
  columns: ColumnDef[] = [
    { field: 'id', header: 'Order', sortable: true },
    { field: 'note', header: 'Note', editable: true, editor: 'text' },
  ];
  sort = [{ column: 0, direction: 'desc' as const }];
  filters = [{ column: 0, conditions: [{ operator: 'notEquals' as const, value: 'A' }] }];
  alive = 0;
  extensions = [
    () => {
      this.alive++;
      return () => {
        this.alive--;
      };
    },
  ];
}

export const providers = [provideClientHydration()];
if (typeof window !== 'undefined') {
  bootstrapApplication(Orders, { providers }).then((app) => {
    const orders: Orders = app.components[0].instance;
    Object.assign(window, {
      test: {
        grid: () => orders.wrapper.gridInstance,
        alive: () => orders.alive,
        update: () =>
          orders.rows.set([
            ['A', 'one'],
            ['B', 'two'],
            ['D', 'four'],
          ]),
        stop: () => app.destroy(),
      },
    });
  });
}
