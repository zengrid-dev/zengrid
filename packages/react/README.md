# @zengrid/react

React wrapper for the ZenGrid high-performance data grid (`@zengrid/core`).

## Installation

For React and React DOM 18 or 19, use the matching 1.7.0 packages once published.

```sh
npm install --save-exact @zengrid/react@1.7.0 @zengrid/core@1.7.0
# or
pnpm add --save-exact @zengrid/react@1.7.0 @zengrid/core@1.7.0
```

[Components and hooks](https://zengrid.dev/guides/react-community/) ·
[Enterprise extensions](https://zengrid.dev/guides/react-enterprise/)

## Usage

```tsx
import '@zengrid/core/styles.css';
import { useRef } from 'react';
import { ZenGrid } from '@zengrid/react';
import type { Zengrid, ColumnDef } from '@zengrid/react';

const columns: ColumnDef[] = [
  { field: 'name', header: 'Name', sortable: true },
  { field: 'score', header: 'Score', sortable: true, editable: true },
];

function App() {
  const gridRef = useRef<Zengrid | null>(null);
  const data = [
    ['Alice', 10],
    ['Bob', 20],
  ];

  return (
    <ZenGrid
      style={{ height: 320 }}
      ref={gridRef}
      defaultData={data}
      columns={columns}
      enableSelection
      onCellClick={({ cell }) => console.log('clicked', cell)}
      onSortChange={(state) => console.log('sorted', state)}
    />
  );
}
```

## Behavior

- Use data to replace rows from your parent or defaultData for local ownership.
- Pass stable per-grid managers or factories in extensions. Structural replacements
  preserve history for compatible rows, columns and identity functions.
- During SSR the grid mounts only after client hydration.

- Mounts the core grid onto an internal container `div` after mount.
- Maps props to `GridOptions`; explicit props take precedence over the
  `options` passthrough object.
- On re-render, changed props are re-applied to the live grid: `data` via
  `setData`, `columns` and all other options via a diffed `updateOptions`.
- Every core grid event is exposed as a typed callback prop
  (`onCellClick`, `onSortChange`, `onDestroy`, ...). Handlers always see the
  latest callback props.
- On unmount, all event handlers are unsubscribed and the grid is destroyed.
- The ref yields the underlying `Zengrid` instance for imperative access
  (`sort`, `filter`, `export`, `pagination`, ...).

## Development

```bash
nx build react
nx test react
nx typecheck react
```
