# @zengrid/vue

Use ZenGrid in Vue 3.5+ applications. Install the wrapper with its matching Core build.
Import the stylesheet once and give the grid a height.

```sh
npm install --save-exact @zengrid/core@1.7.0 @zengrid/vue@1.7.0
# or
pnpm add --save-exact @zengrid/core@1.7.0 @zengrid/vue@1.7.0
```

[Editable Vue grid](https://www.zengrid.dev/guides/vue-data-grid/) ·
[Community setup](https://www.zengrid.dev/guides/vue-community/) ·
[Enterprise extensions](https://www.zengrid.dev/guides/vue-enterprise/)

```vue
<script setup lang="ts">
import { shallowRef } from 'vue'
import { ZenGrid, useGridInstance, useGridState, type ColumnDef } from '@zengrid/vue'
import '@zengrid/core/styles.css'

const grid = useGridInstance()
const state = useGridState(grid)
const rows = shallowRef([['Lisbon', 16], ['Oslo', 22]])
const columns: ColumnDef[] = [
  { field: 'port', header: 'Port', sortable: true },
  { field: 'stock', header: 'Stock', editable: true, editor: 'number' },
]
</script>

<template>
  <ZenGrid :data="rows" :columns="columns" @ready="grid = $event"
    @edit-commit="console.log" style="height: 360px" aria-label="Stock">
    <template #cell-stock="{ value }"><strong>{{ value }}</strong></template>
  </ZenGrid>
  <button :disabled="!state.canUndo" @click="grid?.undoRedo.undo()">Undo</button>
</template>
```

## Binding and ownership

- Use `data` to supply rows by reference. Replace the outer array to reload it. Use
  `defaultData` for initial rows only. Core detaches individual rows before edits.
  Nested cell objects are shared. Treat them as immutable.
- Use `v-model:data` for frontend array edits and undo. This copies the outer list
  once per batch. For large datasets prefer `@edit-commit` or `useGridDiff(grid)`.
- Use `v-model:sort-state`, `v-model:filter-state`, `v-model:selection` and
  zero-based `v-model:current-page` for controlled state. Omit a model to let Core manage it.
- Explicit props take priority over `options` and then `provideZenGrid(options)`
  supplied in an ancestor's setup. The columns prop takes priority over children
  such as `<ZenColumn field="port" header="Port" sortable />`.
- Pass stable arrays for `plugins` and `extensions`. Use `data-mode="backend"`
  and `:on-data-request="load"` for remote rows. Set the total row count and supply
  a function returning a promise of a Core DataLoadResponse.
- Use `#cell-stock`, `#header-stock` and `#editor-stock` for a field named stock.
  Editors receive `value` and `onChange(nextValue)`. The `#overlay` slot renders
  beside the grid in a positioned wrapper. Vue retains injection context in pooled cells.
- Events use Vue template names such as `@cell-click` and `@sort-change`.
  Cell and editor slot rows, selection and edit events use source indices.
- The component ref exposes `grid`. Track replacements with `@ready`.
  Pass a ref or getter to `useGridChanges`, `useGridProposals`, `useGridErrors`,
  `useGridDiff` or `useGridState`. Subscriptions end with the Vue scope.
- Server rendering emits an empty container. The grid initializes on mount.

## Development

Run `pnpm exec nx build vue`, `pnpm exec nx test vue` and `pnpm exec nx typecheck vue`.
Check the built declarations with `pnpm exec nx run vue:verify-package`.
Run `pnpm demo:vue` to build dependencies and start the demo.
Use `pnpm exec nx e2e vue-demo` to check the production demo in Chrome.
