<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import {
  ZenGrid,
  useGridInstance,
  useGridState,
  useGridDiff,
  provideZenGrid,
  type SortState,
  type CellRange,
  type DataLoadRequest,
  type ZenGridProps,
} from '@zengrid/vue';
import { records, columns, monitor } from './inventory';

provideZenGrid({ rowHeight: 42, enableKeyboardNavigation: true, enableSelection: true });
const grid = useGridInstance();
const state = useGridState(grid);
const diff = useGridDiff(grid);
const sort = shallowRef<SortState[]>([]);
const selection = shallowRef<CellRange[]>([]);
const mode = ref('100k');
const dark = ref(false);
const full = ref(false);
const active = ref(false);
const message = ref('Double-click a quantity to edit it. Press Enter to save.');
const search = ref('');
const plugin = monitor((text) => (message.value = text));
const plugins = computed(() => (active.value ? [plugin] : []));
let fail = false;
async function request({ startRow, endRow }: DataLoadRequest) {
  if (fail) {
    fail = false;
    message.value = 'Request failed. Select Retry.';
    throw new Error('Simulated outage');
  }
  message.value = 'Loaded from the local supplier';
  return { startRow, endRow, data: records(endRow - startRow + 1, startRow), totalRows: 100000 };
}
const settings = computed<ZenGridProps>(() => {
  switch (mode.value) {
    case 'remote':
      return { dataMode: 'backend', rowCount: 100000, onDataRequest: request };
    case 'pages':
      return { data: records(1000), pagination: { enabled: true, pageSize: 25 } };
    case 'more':
      return {
        data: records(80),
        infiniteScrolling: { enabled: true },
        onLoadMoreRows: async (n) => records(80, n),
      };
    default:
      return { data: records(mode.value === '100k' ? 100000 : 1000000) };
  }
});
function change() {
  selection.value = [];
  sort.value = [];
  search.value = '';
  message.value = 'Choose a stock level to edit.';
}
function outage() {
  fail = true;
  void grid.value?.refreshData().catch(() => {});
}
</script>
<template>
  <main :class="{ dark }">
    <section>
      <header>
        <span>ZenGrid / Vue</span>
        <button @click="dark = !dark">{{ dark ? 'Light' : 'Dark' }} theme</button>
      </header>
      <h1>Warehouse stock</h1>
      <div class="actions">
        <select v-model="mode" aria-label="Data source" @change="change">
          <option value="100k">100,000 rows</option>
          <option value="1m">1,000,000 rows</option>
          <option value="pages">Local pages</option>
          <option value="remote">Server requests</option>
          <option value="more">Infinite scroll</option>
        </select>
        <template v-if="mode === 'remote'">
          <button @click="outage">Fail request</button>
          <button @click="grid?.retryDataRequest()">Retry</button>
        </template>
        <input
          v-else
          v-model="search"
          type="search"
          placeholder="Filter stock"
          aria-label="Filter stock"
          @input="grid?.filter.setQuick(search)"
        />
        <button :disabled="!state.canUndo" @click="grid?.undoRedo.undo()">Undo</button>
        <button :disabled="!state.canRedo" @click="grid?.undoRedo.redo()">Redo</button>
        <label><input type="checkbox" v-model="full" /> Edit whole rows</label>
        <label><input type="checkbox" v-model="active" /> Monitor</label>
      </div>
      <ZenGrid
        :key="mode"
        v-bind="settings"
        :columns="columns"
        :plugins="plugins"
        :theme="dark ? 'dark' : 'light'"
        :editing="{ editType: full ? 'fullRow' : 'cell' }"
        v-model:sort-state="sort"
        v-model:selection="selection"
        aria-label="Warehouse stock"
        @ready="grid = $event"
        @edit-commit="message = 'Saved ' + $event.newValue"
        style="height: 54vh"
      >
        <template #header-stock><b class="stock-heading">Units in stock</b></template>
        <template #cell-stock="{ value, rowData }">
          <span :class="{ low: value < rowData?.[4] }"
            >{{ value }} {{ value < rowData?.[4] ? '· Low' : '' }}</span
          >
        </template>
        <template #editor-stock="{ value, onChange }">
          <input
            aria-label="Units in stock"
            type="number"
            min="0"
            :value="value"
            @input="onChange(($event.target as HTMLInputElement).valueAsNumber)"
          />
        </template>
      </ZenGrid>
      <footer>
        <output>{{ message }}</output>
        <span
          >{{ state.displayedRowCount.toLocaleString() }} rows ·
          {{ diff.dirtyRowCount }} changed</span
        >
      </footer>
    </section>
  </main>
</template>
