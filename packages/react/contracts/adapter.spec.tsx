import './setup';
import { useRef, useEffect, StrictMode } from 'react';
import { render, fireEvent, act } from '@testing-library/react';
import { ZenGrid, Zengrid, useGridDiff, type GridPlugin } from '../src/index';
import { mount, columns, rows, sorted } from './shared';

it('loads local rows in auto mode without a supplier', () => {
  const { grid } = mount({ dataMode: 'auto' });
  expect(grid.getDataMode()).toBe('frontend');
  expect(grid.getData(0, 0)).toBe('A');
});
it('refreshes equal length replacement data in the DOM', async () => {
  const { cell, update, grid } = mount();
  expect(cell()?.textContent).toBe('A');
  update({
    data: [
      ['X', 'xx'],
      ['Y', 'yy'],
      ['Z', 'zz'],
    ],
  });
  await act(async () => new Promise((r) => setTimeout(r, 40)));
  expect(grid.getData(0, 0)).toBe('X');
  expect(cell()?.textContent).toBe('X');
});
it('renders appended and removed rows', async () => {
  const { cell, update } = mount();
  update({ data: [...rows(), ['Z', 'zz']] });
  await act(async () => new Promise((r) => setTimeout(r, 60)));
  expect(cell(3)?.textContent).toBe('Z');
  update({ data: [] });
  await act(async () => new Promise((r) => setTimeout(r, 60)));
  expect(cell()).toBeNull();
});
it('recalculates the rendered height when rowHeight changes', () => {
  const { grid, update } = mount();
  expect(grid.getDimensions().height).toBe(90);
  update({ rowHeight: 48 });
  expect(grid.getDimensions().height).toBe(144);
});
it('switches themes on prop updates', () => {
  const { grid, update } = mount({ theme: 'dark' });
  expect(grid.getThemeName()).toBe('dark');
  update({ theme: 'light' });
  expect(grid.getThemeName()).toBe('light');
});
it('preserves Core host classes on className changes', () => {
  const { grid, update } = mount({ className: 'old', theme: 'dark' });
  expect(grid.getContainer().classList.contains('zg-grid')).toBe(true);
  update({ className: 'new' });
  expect(grid.getContainer().className).toContain('zg-grid');
});
it('forwards the accessible name to a grid', () => {
  const { container } = render(
    <ZenGrid columns={columns} data={rows()} aria-label="Orders" enableA11y />
  );
  expect(container.querySelector('[role="grid"]')?.getAttribute('aria-label')).toBe('Orders');
});
it('enables selection after mount', () => {
  const { ref, update, cell } = mount({ enableSelection: false });
  update({ enableSelection: true });
  fireEvent.click(cell()!);
  expect(ref.current!.selection.getActive()).toEqual({ row: 0, col: 0 });
});
it('changes page size from props', () => {
  const { grid, update } = mount({ pagination: { enabled: true, pageSize: 2 } });
  expect(grid.pagination.getPageSize()).toBe(2);
  update({ pagination: { enabled: true, pageSize: 1 } });
  expect(grid.pagination.getPageSize()).toBe(1);
});
it('switches into backend mode and fetches', async () => {
  const fetch = jest.fn(async () => ({ data: rows(), totalRows: 3, startRow: 0, endRow: 3 }));
  const { update, ref } = mount();
  update({ dataMode: 'backend', onDataRequest: fetch });
  await act(async () => {});
  expect(ref.current!.getDataMode()).toBe('backend');
  expect(fetch).toHaveBeenCalled();
});
it('switches back to frontend when data reference is unchanged', () => {
  const { update, ref } = mount({
    dataMode: 'backend',
    onDataRequest: () => new Promise(() => {}),
  });
  update({ dataMode: 'frontend', onDataRequest: undefined });
  expect([ref.current!.getDataMode(), ref.current!.getData(0, 0)]).toEqual(['frontend', 'A']);
});
it('publishes the initialized instance in the parent mount effect', () => {
  let ready = false;
  function Parent() {
    const ref = useRef<Zengrid>(null);
    useEffect(() => {
      ready = !!ref.current;
    }, []);
    return <ZenGrid ref={ref} columns={columns} data={rows()} />;
  }
  render(<Parent />);
  expect(ready).toBe(true);
});
it('useGridDiff(ref.current) subscribes after the grid mounts', () => {
  let grid: Zengrid | null = null;
  function Parent() {
    const ref = useRef<Zengrid>(null);
    const diff = useGridDiff(ref.current);
    return (
      <>
        <ZenGrid ref={ref} columns={columns} data={rows()} />
        <button
          onClick={() => {
            grid = ref.current;
            grid!.mutations.proposeCell(
              { sourceRow: 0, col: 1, value: 'D' },
              { actor: 'app', origin: 'human' }
            );
          }}
        >
          propose
        </button>
        <output>{diff.totalCount}</output>
      </>
    );
  }
  const result = render(<Parent />);
  fireEvent.click(result.getByRole('button'));
  expect((grid as Zengrid | null)?.signals.changes.peek()).toHaveLength(1);
  expect(result.container.querySelector('output')!.textContent).toBe('1');
});
it('cleans up installed plugins if later setup fails', () => {
  const dispose = jest.fn();
  const first: GridPlugin = { name: 'first', phase: 400, setup: () => {}, dispose };
  const bad: GridPlugin = {
    name: 'bad',
    phase: 401,
    setup: () => {
      throw Error('broken setup');
    },
  };
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => mount({ plugins: [first, bad] })).toThrow('broken setup');
  error.mockRestore();
  expect(dispose).toHaveBeenCalledTimes(1);
});
it('keeps StrictMode plugin teardown balanced for 100 mount cycles', () => {
  let alive = 0;
  const p: GridPlugin = {
    name: 'count',
    phase: 310,
    setup() {
      alive++;
      return { teardown: [() => alive--] };
    },
  };
  for (let i = 0; i < 100; i++) {
    const result = render(
      <StrictMode>
        <ZenGrid plugins={[p]} columns={columns} data={rows()} />
      </StrictMode>
    );
    expect(alive).toBe(1);
    expect(result.container.querySelectorAll('.zg-viewport')).toHaveLength(1);
    result.unmount();
    expect(alive).toBe(0);
  }
}, 30000);
it('does not silently discard a plugin colliding with a built-in name', () => {
  const setup = jest.fn();
  const { grid } = mount({ plugins: [{ name: 'sort', phase: 10, setup }] });
  expect(grid.getPluginHost().has('sort')).toBe(true);
  expect(setup).toHaveBeenCalled();
});
it('delivers mapped key events during keyboard navigation', () => {
  const cb = jest.fn();
  const { grid } = mount({ enableKeyboardNavigation: true, onKeyDown: cb });
  fireEvent.keyDown(grid.getContainer(), { key: 'ArrowDown' });
  expect(cb).toHaveBeenCalledTimes(1);
});
it('does not reset sort on an unrelated parent state update with an inline plugin', () => {
  const plugin = () => ({ name: 'example', phase: 400, setup() {} });
  const { update, grid, ref } = mount({ plugins: [plugin()] });
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  update({ plugins: [plugin()] });
  expect(ref.current!.sort.getState()).toEqual([{ column: 0, direction: 'desc' }]);
});
it('restores the actual column width after a colWidth prop change', () => {
  const { update, grid } = mount({ colWidth: 110 });
  expect(grid.getColumnPosition(0).width).toBe(110);
  update({ colWidth: 160 });
  expect(grid.getColumnPosition(0).width).toBe(160);
});
it('enables pagination on rerender', () => {
  const { update, ref } = mount();
  update({ pagination: { enabled: true, pageSize: 1 } });
  expect(ref.current!.rows.getDisplayedRowCount()).toBe(1);
});
it('enables keyboard navigation on rerender', () => {
  const { update, ref } = mount({ enableKeyboardNavigation: false });
  update({ enableKeyboardNavigation: true });
  expect(ref.current!.getPluginHost().has('keyboard')).toBe(true);
});
it('enables infinite scrolling on rerender', () => {
  const { update, ref } = mount();
  update({ infiniteScrolling: { enabled: true }, onLoadMoreRows: async () => [] });
  expect(ref.current!.getPluginHost().has('infinite-scroll')).toBe(true);
});
it('retains visible selection across a sort and state snapshot replay', () => {
  const { grid } = mount();
  sorted(grid);
  grid.selection.selectCell(2, 0);
  const snapshot = grid.state.getSnapshot();
  grid.sort.clear();
  grid.filter.clear();
  grid.state.applySnapshot(snapshot);
  expect(grid.rows.getDisplayedRowCount()).toBe(2);
  expect(grid.rows.toSourceIndex(0)).toBe(2);
  expect(grid.selection.isSelected(2, 0)).toBe(true);
});

it('can drop reordered plugins with dependencies in their installation order', () => {
  const a: GridPlugin = { name: 'base', phase: 301, setup() {} };
  const b: GridPlugin = { name: 'derived', phase: 302, dependencies: ['base'], setup() {} };
  const { update, grid } = mount({ plugins: [a, b] });
  update({ plugins: [b, a] });
  update({ plugins: [] });
  expect(grid.getPluginHost().has(a.name)).toBe(false);
});

it('keeps edits and the first defaultData when an uncontrolled parent rerenders', () => {
  const { grid, update } = mount({ data: undefined, defaultData: rows() });
  sorted(grid);
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.editing.commitEdit();
  update({ defaultData: [['X', 'xx']] });
  expect(grid.rows.getSourceRowCount()).toBe(3);
  expect(grid.getData(2, 1)).toBe('new');
});
