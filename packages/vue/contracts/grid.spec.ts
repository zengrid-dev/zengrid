import {
  createApp,
  h,
  inject,
  nextTick,
  provide,
  shallowReactive,
  shallowRef,
  type Slots,
} from 'vue';
import {
  ZenGrid,
  ZenColumn,
  provideZenGrid,
  useGridInstance,
  useGridDiff,
  useGridState,
  type Zengrid,
  type ColumnDef,
  type ZenGridProps,
} from '../src';

const columns: ColumnDef[] = [
  { field: 'id', header: 'ID', sortable: true },
  { field: 'note', header: 'Note', editable: true, editor: 'text' },
];
const rows = () => [
  ['A', 'aa'],
  ['B', 'bb'],
  ['C', 'cc'],
];
const sorted = (grid: Zengrid) => {
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'A');
  grid.refresh();
};
beforeEach(() => {
  jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(360);
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
});
const cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup.splice(0).forEach((fn) => fn());
  jest.restoreAllMocks();
});
function mount(input: ZenGridProps = {}, slots: Slots = {}) {
  const props = shallowReactive<ZenGridProps>({ data: rows(), columns, ...input });
  const host = document.body.appendChild(document.createElement('div'));
  const component = shallowRef<{ grid: Zengrid }>();
  const instance = useGridInstance();
  const app = createApp({
    setup() {
      provide('unit', 'USD');
      provideZenGrid({ rowHeight: 39 });
      const diff = useGridDiff(instance);
      const state = useGridState(instance);
      return () =>
        h(
          ZenGrid,
          {
            ...props,
            ref: component,
            onReady: (g: Zengrid) => {
              instance.value = g;
              input.onReady?.(g);
            },
          },
          {
            ...slots,
            overlay: () => h('output', diff.value.totalCount + '/' + state.value.displayedRowCount),
          }
        );
    },
  });
  app.mount(host);
  const dispose = () => {
    app.unmount();
    host.remove();
  };
  cleanup.push(dispose);
  return { grid: instance.value!, component, host, props, instance, dispose };
}

test('merges settings, updates in place and replaces structural providers with the view intact', async () => {
  const warning = jest.spyOn(console, 'warn');
  const { grid, props, component, instance, host } = mount();
  expect(grid.getDimensions().height).toBe(117);
  props.options = { rowHeight: 42 };
  props.rowHeight = 50;
  await nextTick();
  expect(component.value?.grid === grid).toBe(true);
  expect(grid.getDimensions().height).toBe(150);
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'yes');
  grid.editing.commitEdit();
  await nextTick();
  expect(host.querySelector('output')?.textContent).toBe('1/2');
  props.enableKeyboardNavigation = false;
  await nextTick();
  expect(instance.value === grid).toBe(false);
  expect(instance.value?.getData(2, 1)).toBe('yes');
  expect(instance.value?.rows.toSourceIndex(0)).toBe(2);
  expect(instance.value?.undoRedo.canUndo()).toBe(true);
  expect(warning).not.toHaveBeenCalled();
});

test('controlled state, source coordinates, immutable edits and undo', async () => {
  const changes = jest.fn(),
    commit = jest.fn(),
    selection = jest.fn();
  const data = rows();
  const { grid, props } = mount({
    data,
    'onUpdate:data': changes,
    onEditCommit: commit,
    'onUpdate:selection': selection,
  });
  sorted(grid);
  props.selection = [{ startRow: 2, endRow: 2, startCol: 0, endCol: 1 }];
  await nextTick();
  expect(grid.selection.isSelected(2, 1)).toBe(true);
  expect(selection).not.toHaveBeenCalled();
  grid.selection.clear();
  expect(selection).toHaveBeenCalledWith([]);
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.editing.commitEdit();
  await nextTick();
  expect(commit.mock.calls[0][0].cell.row).toBe(2);
  expect(data).toEqual(rows());
  expect(changes).toHaveBeenCalledTimes(1);
  props.data = changes.mock.calls[0][0];
  expect(props.data?.[2][1]).toBe('new');
  await nextTick();
  grid.undoRedo.undo();
  await nextTick();
  expect(grid.getData(2, 1)).toBe('cc');
  expect(props.data?.[2][1]).toBe('new');
  expect(changes.mock.calls[1][0]).toEqual(rows());
});

test('a veto creates no undo entry or model update', async () => {
  const commit = jest.fn();
  const { grid } = mount({
    columns: [columns[0], { ...columns[1], valueSetter: () => false }],
    onEditCommit: commit,
    'onUpdate:data': commit,
  });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'skip');
  grid.editing.commitEdit();
  await nextTick();
  expect(commit).not.toHaveBeenCalled();
  expect(grid.undoRedo.canUndo()).toBe(false);
});
test('declarative columns, injected slot context, pooled cells and custom editor focus', async () => {
  const Money = {
    setup: () => {
      const unit = inject('unit');
      return () => h('strong', String(unit));
    },
  };
  const { host, grid } = mount(
    { columns: undefined },
    {
      default: () => columns.map((c) => h(ZenColumn, c)),
      'header-note': () => [h(Money)],
      'cell-note': ({ cell, value }) => [h('em', cell.row + ':' + value)],
      'editor-note': ({ value, onChange }) => [
        h('input', {
          value,
          onInput: (e: Event) => onChange((e.target as HTMLInputElement).value),
        }),
      ],
    }
  );
  await nextTick();
  expect(host.querySelector('strong')?.textContent).toBe('USD');
  sorted(grid);
  await nextTick();
  expect(host.querySelector('.zg-cell[data-row="0"][data-col="1"] em')?.textContent).toBe('2:cc');
  grid.editing.startEdit({ row: 0, col: 1 });
  await nextTick();
  const editor = host.querySelector('input')!;
  expect(document.activeElement === editor).toBe(true);
  editor.value = 'edited';
  editor.dispatchEvent(new Event('input'));
  grid.editing.commitEdit();
  await nextTick();
  expect(grid.getData(2, 1)).toBe('edited');
  expect(editor.isConnected).toBe(false);
});

test('page changes, plugin replacement and reverse extension cleanup', async () => {
  const calls: string[] = [];
  const plugin = () => ({
    name: 'vue-test',
    phase: 395,
    setup: () => {
      calls.push('setup');
    },
    dispose: () => {
      calls.push('off');
    },
  });
  const page = jest.fn();
  const { grid, props, component } = mount({
    plugins: [plugin()],
    pagination: { enabled: true, pageSize: 1 },
    currentPage: 1,
    'onUpdate:currentPage': page,
    extensions: [
      () => () => {
        calls.push('a');
      },
      () => () => {
        calls.push('b');
      },
    ],
  });
  expect(grid.pagination.getCurrentPage()).toBe(1);
  grid.pagination.next();
  expect(page).toHaveBeenCalledWith(2);
  props.currentPage = 2;
  props.plugins = [plugin()];
  props.extensions = [];
  await nextTick();
  expect(component.value?.grid === grid).toBe(true);
  expect(calls).toEqual(['setup', 'b', 'a', 'off', 'setup']);
});
test('a valueSetter refreshes sibling cells and leaves parent rows alone', async () => {
  const data = rows();
  const { grid, host } = mount({
    data,
    columns: [
      columns[0],
      {
        ...columns[1],
        valueSetter: ({ data, newValue }) => {
          if (!Array.isArray(data)) return false;
          data[0] = 'D';
          data[1] = newValue;
          return true;
        },
      },
    ],
  });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.editing.commitEdit();
  await nextTick();
  expect(host.querySelector('.zg-cell[data-row="0"][data-col="0"]')?.textContent).toBe('D');
  expect(data).toEqual(rows());
});
test('auto mode uses the supplier and changing to local data replaces the grid', async () => {
  const request = jest.fn(async () => ({ data: rows(), totalRows: 3, startRow: 0, endRow: 3 }));
  const { grid, props, instance } = mount({ dataMode: 'auto', onDataRequest: request });
  await nextTick();
  expect(grid.getDataMode()).toBe('backend');
  expect(request).toHaveBeenCalled();
  props.onDataRequest = undefined;
  await nextTick();
  expect(instance.value?.getData(1, 0)).toBe('B');
});

test('a previously ignored model value can be loaded after an independent data replacement', async () => {
  const update = jest.fn();
  const { grid, props } = mount({ data: rows(), 'onUpdate:data': update });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'saved');
  grid.editing.commitEdit();
  await nextTick();
  const snapshot = update.mock.calls[0][0];
  expect(snapshot[2][1]).toBe('saved');
  const external = rows();
  external[2][1] = 'external';
  props.data = external;
  await nextTick();
  expect(grid.getData(2, 1)).toBe('external');
  props.data = snapshot;
  await nextTick();
  expect(grid.getData(2, 1)).toBe('saved');
});
