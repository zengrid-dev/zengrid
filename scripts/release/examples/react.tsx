import { StrictMode, createRef, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { ZenGrid, type ColumnDef, type Zengrid } from '@zengrid/react';

const ref = createRef<Zengrid>();
const columns: ColumnDef[] = [
  { field: 'id', header: 'Order', sortable: true },
  { field: 'note', header: 'Note', editable: true, editor: 'text' },
];
let alive = 0;
const extensions = [
  () => {
    alive++;
    return {
      destroy() {
        alive--;
      },
    };
  },
];
let update: () => void;
function Orders() {
  const [rows, setRows] = useState([
    ['A', 'one'],
    ['B', 'two'],
    ['C', 'three'],
  ]);
  update = () =>
    setRows([
      ['A', 'one'],
      ['B', 'two'],
      ['D', 'four'],
    ]);
  return (
    <ZenGrid
      ref={ref}
      style={{ height: 320 }}
      columns={columns}
      data={rows}
      sortState={[{ column: 0, direction: 'desc' }]}
      filterState={[{ column: 0, conditions: [{ operator: 'notEquals', value: 'A' }] }]}
      extensions={extensions}
    />
  );
}
export const app = (
  <StrictMode>
    <Orders />
  </StrictMode>
);
if (typeof document !== 'undefined') {
  const root = hydrateRoot(document.getElementById('orders')!, app);
  Object.assign(window, {
    test: {
      grid: () => ref.current,
      alive: () => alive,
      update: () => update(),
      stop: () => root.unmount(),
    },
  });
}
