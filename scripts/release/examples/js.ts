import { Zengrid, createGridExtensions, type GridOptions, type GridEvents } from '@zengrid/core';
const options: GridOptions = {
  rowCount: 3,
  colCount: 2,
  rowHeight: 32,
  colWidth: 160,
  autoRender: true,
  columns: [
    { field: 'id', header: 'Order', sortable: true },
    { field: 'note', header: 'Note', editable: true, editor: 'text' },
  ],
};
const grid = new Zengrid(document.getElementById('orders')!, options);
grid.setData([
  ['A', 'one'],
  ['B', 'two'],
  ['C', 'three'],
]);
grid.render();
grid.sort.apply([{ column: 0, direction: 'desc' }]);
grid.filter.set(0, 'notEquals', 'A');
const extensions = createGridExtensions(grid);
let alive = 0;
extensions.update([
  (g) => {
    alive++;
    const off = g.on('edit:commit', (e: GridEvents['edit:commit']) => console.log(e.newValue));
    return () => {
      off();
      alive--;
    };
  },
]);
Object.assign(window, {
  test: {
    grid: () => grid,
    alive: () => alive,
    update: () =>
      grid.setData([
        ['A', 'one'],
        ['B', 'two'],
        ['D', 'four'],
      ]),
    stop() {
      extensions.dispose();
      grid.destroy();
    },
  },
});
