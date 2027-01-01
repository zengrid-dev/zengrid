import { createSSRApp, h, shallowRef } from 'vue';
import { ZenGrid, type ZenGridProps, type Zengrid } from '@zengrid/vue';

const rows = shallowRef([['A', 'one'], ['B', 'two'], ['C', 'three']]);
let instance: Zengrid | undefined;
let alive = 0;
const options: ZenGridProps = {
  columns: [
    { field: 'id', header: 'Order', sortable: true },
    { field: 'note', header: 'Note', editable: true, editor: 'text' },
  ],
  sortState: [{ column: 0, direction: 'desc' }],
  filterState: [{ column: 0, conditions: [{ operator: 'notEquals', value: 'A' }] }],
  extensions: [() => {
    alive++;
    return () => { alive--; };
  }],
  onReady: grid => { instance = grid; },
};
export const app = createSSRApp({
  render: () => h(ZenGrid, { ...options, data: rows.value, style: { height: '320px' } }),
});

if (typeof document !== 'undefined') {
  app.mount('#orders');
  Object.assign(window, {
    test: {
      grid: () => instance,
      alive: () => alive,
      update() { rows.value = [['A', 'one'], ['B', 'two'], ['D', 'four']]; },
      stop() { app.unmount(); },
    },
  });
}
