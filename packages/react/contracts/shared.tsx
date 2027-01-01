import { createRef } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { ZenGrid, TextEditor, type ZenGridProps, type Zengrid, type ColumnDef } from '../src/index';

export const columns: ColumnDef[] = [
  { field: 'id', header: 'ID', sortable: true },
  { field: 'note', header: 'Note', editable: true, editor: TextEditor },
];
export const rows = () => [
  ['A', 'aa'],
  ['B', 'bb'],
  ['C', 'cc'],
];
type MountedGrid = RenderResult & {
  ref: ReturnType<typeof createRef<Zengrid>>;
  grid: Zengrid;
  props: ZenGridProps;
  cell: (row?: number, col?: number) => HTMLElement | null;
  update: (patch: ZenGridProps) => void;
};
export function mount(initial: ZenGridProps = {}): MountedGrid {
  const ref = createRef<Zengrid>();
  const props = { data: rows(), columns, ...initial };
  const result = render(<ZenGrid {...props} ref={ref} />);
  return {
    ...result,
    ref,
    props,
    grid: ref.current!,
    cell: (row = 0, col = 0) =>
      result.container.querySelector<HTMLElement>(
        '.zg-cell[data-row="' + row + '"][data-col="' + col + '"]'
      ),
    update: (patch: ZenGridProps) => result.rerender(<ZenGrid {...props} {...patch} ref={ref} />),
  };
}
export function sorted(grid: Zengrid) {
  grid.sort.apply([{ column: 0, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'A');
}
