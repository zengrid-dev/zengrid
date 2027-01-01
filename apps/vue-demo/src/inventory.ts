import type { ColumnDef, GridPlugin } from '@zengrid/vue';

const items = ['Gauze', 'Bottles', 'Gloves', 'Labels', 'Trays', 'Pipettes', 'Cartons'];
export function records(count: number, offset = 0) {
  return Array.from({ length: count }, (_, i) => {
    const n = i + offset;
    return [
      10001 + n,
      items[n % items.length],
      ['North', 'Central', 'East'][n % 3],
      (n * 37) % 149,
      25 + (n % 35),
    ];
  });
}
export const columns: ColumnDef[] = [
  { field: 'id', header: 'Item #', sortable: true, width: 132 },
  {
    field: 'item',
    header: 'Product',
    sortable: true,
    filterable: true,
    width: 212,
    editable: true,
    editor: 'text',
  },
  { field: 'site', header: 'Location', sortable: true, filterable: true, width: 180 },
  {
    field: 'stock',
    header: 'Stock',
    sortable: true,
    editable: true,
    width: 175,
    validator: ({ value }) =>
      (Number.isSafeInteger(value) && Number(value) >= 0) || 'Enter a non-negative whole number',
  },
  { field: 'target', header: 'Reorder point', editable: true, editor: 'number', width: 260 },
];
export function monitor(log: (message: string) => void): GridPlugin {
  return {
    name: 'inventory',
    phase: 390,
    setup() {
      log('Monitor attached');
      return { teardown: [() => log('Monitor detached')] };
    },
  };
}
