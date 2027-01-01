import { createRef, StrictMode } from 'react';
import type { Ref } from 'react';
import { render } from '@testing-library/react';
import { Zengrid } from '@zengrid/core';
import type { ColumnDef, GridEvents, GridPlugin } from '@zengrid/core';
import { ZenGrid } from './ZenGrid';
import type { ZenGridProps } from './types';
import { EVENT_PROP_MAP } from './event-map';

const COLUMNS: ColumnDef[] = [
  { field: 'name', header: 'Name' },
  { field: 'score', header: 'Score' },
];

const INITIAL_DATA: any[][] = [
  ['Alice', 10],
  ['Bob', 20],
  ['Carol', 30],
];

function renderGrid(props: Partial<ZenGridProps> = {}, ref?: Ref<Zengrid | null>) {
  return render(
    <ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} {...props} />
  );
}

beforeAll(() => {
  // jsdom reports 0x0 boxes; the grid needs a sized container to render.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return 400;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return 300;
    },
  });
});

describe('ZenGrid', () => {
  it('mounts the core grid on the container and exposes it via ref', () => {
    const ref = createRef<Zengrid | null>();
    const { container } = renderGrid({}, ref);

    const host = container.firstElementChild;
    expect(host).not.toBeNull();
    expect(host!.classList.contains('zg-grid')).toBe(true);

    expect(ref.current).toBeInstanceOf(Zengrid);
    expect(ref.current!.getData(0, 0)).toBe('Alice');
    expect(ref.current!.getData(2, 1)).toBe(30);
  });

  it('derives rowCount/colCount from data and columns', () => {
    const ref = createRef<Zengrid | null>();
    renderGrid({}, ref);

    expect(ref.current!.getDimensions()).toEqual({ width: 200, height: 90 });
  });

  it('re-applies data via setData when the data prop changes', () => {
    const ref = createRef<Zengrid | null>();
    const { rerender } = renderGrid({}, ref);

    const setDataSpy = jest.spyOn(ref.current!, 'setData');
    const nextData: any[][] = [['Dave', 99]];

    rerender(<ZenGrid ref={ref} data={nextData} columns={COLUMNS} />);

    expect(setDataSpy).toHaveBeenCalledTimes(1);
    expect(setDataSpy).toHaveBeenCalledWith(nextData);
    expect(ref.current!.getData(0, 0)).toBe('Dave');
  });

  it('does not re-apply data when the reference is unchanged', () => {
    const ref = createRef<Zengrid | null>();
    const { rerender } = renderGrid({}, ref);

    const setDataSpy = jest.spyOn(ref.current!, 'setData');
    rerender(<ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} />);

    expect(setDataSpy).not.toHaveBeenCalled();
  });

  it('re-applies columns via updateOptions when the columns prop changes', () => {
    const ref = createRef<Zengrid | null>();
    const { rerender } = renderGrid({}, ref);

    const updateSpy = jest.spyOn(ref.current!, 'updateOptions');
    const nextColumns: ColumnDef[] = [
      { field: 'name', header: 'Full Name' },
      { field: 'score', header: 'Points' },
    ];

    rerender(<ZenGrid ref={ref} data={INITIAL_DATA} columns={nextColumns} />);

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith({ columns: nextColumns });
  });

  it('re-applies only changed option props on re-render', () => {
    const ref = createRef<Zengrid | null>();
    const { rerender } = renderGrid({}, ref);

    const updateSpy = jest.spyOn(ref.current!, 'updateOptions');
    rerender(<ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} rowHeight={44} />);

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith({ rowHeight: 44 });

    updateSpy.mockClear();
    rerender(<ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} rowHeight={44} />);
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('lets explicit props take precedence over the options object', () => {
    const ref = createRef<Zengrid | null>();
    renderGrid({ options: { rowHeight: 50 }, rowHeight: 44 }, ref);

    expect(ref.current!.getDimensions()).toEqual({ width: 200, height: 132 });
  });

  it('exposes grid events as typed callback props', () => {
    const onCellClick = jest.fn();
    const ref = createRef<Zengrid | null>();
    const { container } = renderGrid({ onCellClick }, ref);

    const scrollContainer = container.querySelector('.zg-scroll-container') as HTMLElement;
    expect(scrollContainer).toBeTruthy();

    const cell = document.createElement('div');
    cell.className = 'zg-cell';
    cell.setAttribute('data-row', '1');
    cell.setAttribute('data-col', '1');
    scrollContainer.appendChild(cell);
    cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onCellClick).toHaveBeenCalledTimes(1);
    const payload = onCellClick.mock.calls[0][0] as GridEvents['cell:click'];
    expect(payload.cell).toEqual({ row: 1, col: 1 });
    expect(payload.value).toBe(20);
    expect(payload.nativeEvent).toBeInstanceOf(MouseEvent);
  });

  it('event handlers always see the latest callback props', () => {
    const first = jest.fn();
    const second = jest.fn();
    const ref = createRef<Zengrid | null>();
    const { container, rerender } = renderGrid({ onCellClick: first }, ref);

    rerender(<ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} onCellClick={second} />);

    const scrollContainer = container.querySelector('.zg-scroll-container') as HTMLElement;
    const cell = document.createElement('div');
    cell.className = 'zg-cell';
    cell.setAttribute('data-row', '0');
    cell.setAttribute('data-col', '0');
    scrollContainer.appendChild(cell);
    cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('sorting works through the exposed grid instance', () => {
    const onSortChange = jest.fn();
    const ref = createRef<Zengrid | null>();
    renderGrid({ onSortChange }, ref);

    ref.current!.sort.apply([{ column: 0, direction: 'desc' }]);

    expect(onSortChange).toHaveBeenCalled();
    expect(ref.current!.sort.getState()).toEqual([{ column: 0, direction: 'desc' }]);
  });

  it('destroys the grid on unmount without redundant off() calls', () => {
    const ref = createRef<Zengrid | null>();
    const { container, unmount } = renderGrid({}, ref);

    const instance = ref.current!;
    const destroySpy = jest.spyOn(instance, 'destroy');
    const offSpy = jest.spyOn(instance, 'off');

    unmount();

    expect(destroySpy).toHaveBeenCalledTimes(1);
    expect(offSpy).not.toHaveBeenCalled();
    expect(ref.current).toBeNull();
    expect(container.firstElementChild).toBeNull();
  });

  it('resets data, columns, and options when props transition to undefined', () => {
    const ref = createRef<Zengrid | null>();
    const { rerender } = renderGrid(
      { headerHeight: 48, theme: 'dark' },
      ref
    );

    const setDataSpy = jest.spyOn(ref.current!, 'setData');
    const updateSpy = jest.spyOn(ref.current!, 'updateOptions');

    rerender(
      <ZenGrid
        ref={ref}
        data={undefined}
        columns={undefined}
        headerHeight={undefined}
        theme={undefined}
      />
    );

    expect(setDataSpy).toHaveBeenCalledWith([]);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    const patch = updateSpy.mock.calls[0][0];
    expect(patch).toHaveProperty('columns', undefined);
    expect(patch).toHaveProperty('headerHeight', undefined);
    expect(patch).toHaveProperty('theme', undefined);
  });

  it('installs plugins before calling setData on mount', () => {
    const callOrder: string[] = [];
    const usePluginSpy = jest
      .spyOn(Zengrid.prototype, 'usePlugin')
      .mockImplementation(function (this: Zengrid, plugin: GridPlugin) {
        callOrder.push(`usePlugin:${plugin.name}`);
      });
    const setDataSpy = jest
      .spyOn(Zengrid.prototype, 'setData')
      .mockImplementation(function () {
        callOrder.push('setData');
      });

    const plugin: GridPlugin = {
      name: 'order-probe',
      phase: 100,
      setup: () => {},
    };

    try {
      renderGrid({ plugins: [plugin] });
      expect(callOrder.indexOf('usePlugin:order-probe')).toBeGreaterThanOrEqual(0);
      expect(callOrder.indexOf('setData')).toBeGreaterThan(
        callOrder.indexOf('usePlugin:order-probe')
      );
    } finally {
      usePluginSpy.mockRestore();
      setDataSpy.mockRestore();
    }
  });

  it('does not call setData in backend data mode on mount or updates', () => {
    const setDataSpy = jest.spyOn(Zengrid.prototype, 'setData');
    try {
      const ref = createRef<Zengrid | null>();
      const { rerender } = render(
        <ZenGrid
          ref={ref}
          dataMode="backend"
          options={{ rowCount: 100, colCount: 2 }}
          data={INITIAL_DATA}
        />
      );
      expect(setDataSpy).not.toHaveBeenCalled();

      rerender(
        <ZenGrid
          ref={ref}
          dataMode="backend"
          options={{ rowCount: 100, colCount: 2 }}
          data={[['X', 1]]}
        />
      );
      expect(setDataSpy).not.toHaveBeenCalled();
    } finally {
      setDataSpy.mockRestore();
    }
  });

  it('installs newly added plugins post-mount without duplicating existing ones', () => {
    const setupA = jest.fn();
    const setupB = jest.fn();
    const pluginA: GridPlugin = { name: 'plugin-a', phase: 100, setup: setupA };
    const pluginB: GridPlugin = { name: 'plugin-b', phase: 100, setup: setupB };

    const ref = createRef<Zengrid | null>();
    const { rerender } = renderGrid({ plugins: [pluginA] }, ref);
    expect(setupA).toHaveBeenCalledTimes(1);
    expect(setupB).not.toHaveBeenCalled();

    rerender(
      <ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} plugins={[pluginA, pluginB]} />
    );
    expect(setupA).toHaveBeenCalledTimes(1);
    expect(setupB).toHaveBeenCalledTimes(1);
    expect(ref.current!.getPluginHost().has('plugin-b')).toBe(true);
  });

  it('handles React StrictMode double-mount cleanly', () => {
    const ref = createRef<Zengrid | null>();
    const { unmount } = render(
      <StrictMode>
        <ZenGrid ref={ref} data={INITIAL_DATA} columns={COLUMNS} />
      </StrictMode>
    );

    expect(ref.current).toBeInstanceOf(Zengrid);
    expect(ref.current!.getData(0, 0)).toBe('Alice');
    unmount();
    expect(ref.current).toBeNull();
  });

  it('maps every core grid event to a callback prop', () => {
    // Compile-time: EVENT_PROP_MAP satisfies Record<keyof GridEvents, string>.
    // Runtime guard against drift between the map and the core event list.
    expect(Object.keys(EVENT_PROP_MAP).length).toBeGreaterThanOrEqual(66);
    expect(EVENT_PROP_MAP['cell:click']).toBe('onCellClick');
    expect(EVENT_PROP_MAP['destroy']).toBe('onDestroy');
  });

  it('applies className and style to the container', () => {
    renderGrid({ className: 'my-grid', style: { height: 320 } });
    const host = document.querySelector('.my-grid') as HTMLElement;
    expect(host).not.toBeNull();
    expect(host.style.height).toBe('320px');
  });
});
