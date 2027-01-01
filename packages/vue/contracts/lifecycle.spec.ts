import { createSSRApp, createApp, h, shallowRef, nextTick, effectScope } from 'vue';
import { renderToString } from 'vue/server-renderer';
import {
  ZenGrid,
  useGridInstance,
  useGridChanges,
  useGridErrors,
  useGridProposals,
  type SortState,
  type Zengrid,
} from '../src';

beforeEach(() => {
  jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(250);
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(550);
});
afterEach(() => jest.restoreAllMocks());

const data = [['A'], ['B']];
const columns = [{ field: 'label', header: 'Label', sortable: true }];

test('hydrates server markup, reconciles a controlled change once and retains host classes', async () => {
  const sort = shallowRef<SortState[]>([]);
  const name = shallowRef('initial');
  const change = jest.fn((s: SortState[]) => (sort.value = s));
  const root = document.body.appendChild(document.createElement('div'));
  let grid!: Zengrid;
  const component = {
    render: () =>
      h(ZenGrid, {
        class: name.value,
        columns,
        data,
        sortState: sort.value,
        'onUpdate:sortState': change,
        onReady: (value: Zengrid) => (grid = value),
      }),
  };
  const warn = jest.spyOn(console, 'warn');
  root.innerHTML = await renderToString(createSSRApp(component));
  const app = createSSRApp(component);
  app.mount(root);
  try {
    expect(root.querySelectorAll('.zg-viewport')).toHaveLength(1);
    const replay = jest.spyOn(grid.sort, 'setState');
    grid.sort.apply([{ column: 0, direction: 'desc' }]);
    name.value = 'updated';
    await nextTick();
    await nextTick();
    expect(change).toHaveBeenCalledTimes(1);
    expect(replay).not.toHaveBeenCalled();
    expect(grid.rows.toSourceIndex(0)).toBe(1);
    expect(grid.getContainer().classList.contains('zg-grid')).toBe(true);
    expect(root.querySelector('.updated')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  } finally {
    app.unmount();
    root.remove();
  }
});
test('failed initialization releases earlier resources', () => {
  const release = jest.fn();
  const root = document.createElement('div');
  const app = createApp({
    render: () =>
      h(ZenGrid, {
        columns,
        data,
        extensions: [
          () => release,
          () => {
            throw Error('extension failed');
          },
        ],
      }),
  });
  const error = jest.fn();
  app.config.errorHandler = error;
  app.mount(root);
  expect(error).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(root.querySelector('.zg-viewport')).toBeNull();
  app.unmount();
});
test('subscriptions follow the instance and release on scope disposal', () => {
  const ref = useGridInstance();
  const scope = effectScope();
  scope.run(() => {
    useGridChanges(ref);
    useGridProposals(ref);
    useGridErrors(ref);
  });
  const el = document.body.appendChild(document.createElement('div'));
  const app = createApp({
    render: () =>
      h(ZenGrid, {
        columns,
        data,
        onReady: (v: Zengrid) => {
          ref.value = v;
        },
      }),
  });
  app.mount(el);
  const signal = ref.value!.signals.changes;
  const previous = signal.subscribe.bind(signal);
  const released = jest.fn();
  const listen = jest.spyOn(signal, 'subscribe').mockImplementation((fn) => {
    const off = previous(fn);
    return () => {
      released();
      off();
    };
  });
  const grid = ref.value;
  ref.value = null;
  ref.value = grid;
  ref.value = null;
  ref.value = grid;
  expect(released).toHaveBeenCalledTimes(1);
  scope.stop();
  expect(released).toHaveBeenCalledTimes(2);
  listen.mockRestore();
  app.unmount();
  el.remove();
});

test('a page listener and a currentPage model can be used together', async () => {
  const page = jest.fn(),
    model = jest.fn();
  const el = document.body.appendChild(document.createElement('div'));
  const ref = useGridInstance();
  const app = createApp({
    render: () =>
      h(ZenGrid, {
        columns,
        data,
        pagination: { enabled: true, pageSize: 1 },
        onReady: (grid: Zengrid) => (ref.value = grid),
        onPageChange: page,
        'onUpdate:currentPage': model,
      }),
  });
  app.mount(el);
  try {
    ref.value!.pagination.next();
    expect(page).toHaveBeenCalledWith(1, 1);
    expect(model).toHaveBeenCalledWith(1);
  } finally {
    app.unmount();
    el.remove();
  }
});
test('instance refs are cleared on grid destruction before the parent scope ends', () => {
  const ref = useGridInstance();
  const el = document.body.appendChild(document.createElement('div'));
  const app = createApp({
    render: () => h(ZenGrid, { columns, data, onReady: (grid: Zengrid) => (ref.value = grid) }),
  });
  app.mount(el);
  expect(ref.value).toBeTruthy();
  app.unmount();
  el.remove();
  expect(ref.value === null).toBe(true);
});
test('an unrelated update never traverses the parent dataset or replays setData', async () => {
  const name = shallowRef('first');
  const ref = useGridInstance();
  let reads = 0;
  const records = new Proxy(
    Array.from({ length: 100000 }, (_, i) => [i]),
    {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    }
  );
  const el = document.body.appendChild(document.createElement('div'));
  const app = createApp({
    render: () =>
      h(ZenGrid, {
        columns,
        data: records,
        class: name.value,
        onReady: (grid: Zengrid) => (ref.value = grid),
      }),
  });
  app.mount(el);
  try {
    const replace = jest.spyOn(ref.value!, 'setData');
    reads = 0;
    name.value = 'second';
    await nextTick();
    expect(reads).toBe(0);
    expect(replace).not.toHaveBeenCalled();
  } finally {
    app.unmount();
    el.remove();
  }
});

test('a grid ref created in parent setup is cleared when the entire app unmounts', () => {
  let instance!: ReturnType<typeof useGridInstance>;
  const app = createApp({
    setup() {
      instance = useGridInstance();
      return () => h(ZenGrid, { columns, data, onReady: (g: Zengrid) => (instance.value = g) });
    },
  });
  app.mount(document.createElement('div'));
  expect(instance.value).toBeTruthy();
  app.unmount();
  expect(instance.value === null).toBe(true);
});
