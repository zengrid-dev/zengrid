import type { Zengrid } from '../grid/grid-core';
import type { ZenGridProps } from './types';

function sameList<T>(a: readonly T[], b: readonly T[], equals: (left: T, right: T) => boolean) {
  return a.length === b.length && a.every((value, i) => equals(value, b[i]));
}

/** Apply only diverging models. Replaying equal state would re-emit change events. */
export function applyModels(grid: Zengrid, props: ZenGridProps) {
  const { sortState, filterState, selection } = props;
  let changed = false;
  if (
    sortState &&
    !sameList(
      sortState,
      grid.sort.getState(),
      (a, b) => a.column === b.column && a.direction === b.direction
    )
  ) {
    changed = true;
    grid.sort.setState([...sortState]);
  }
  if (
    filterState &&
    !sameList(
      filterState,
      grid.filter.getState(),
      (a, b) =>
        a.column === b.column &&
        (a.logic ?? 'AND') === (b.logic ?? 'AND') &&
        sameList(
          a.conditions,
          b.conditions,
          (x, y) =>
            x.operator === y.operator &&
            Object.is(x.value, y.value) &&
            !!x.caseSensitive === !!y.caseSensitive
        )
    )
  ) {
    changed = true;
    grid.filter.setState([...filterState]);
  }
  if (changed) grid.refresh();
  if (props.currentPage !== undefined && props.currentPage !== grid.pagination.getCurrentPage()) {
    grid.pagination.goTo(props.currentPage);
  }
  if (
    selection &&
    grid.getPluginHost().has('selection') &&
    !sameList(
      selection,
      grid.selection.getRanges(),
      (a, b) =>
        a.startRow === b.startRow &&
        a.startCol === b.startCol &&
        a.endRow === b.endRow &&
        a.endCol === b.endCol
    )
  ) {
    grid.selection.clear();
    for (const range of selection)
      grid.selection.selectRange(range.startRow, range.startCol, range.endRow, range.endCol, true);
  }
}
