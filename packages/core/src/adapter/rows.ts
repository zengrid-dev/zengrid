import type { ZenGridProps } from './types';

type Rows = NonNullable<ZenGridProps['data']>;

export { createRowSnapshot as ownRows } from '../data/data-accessor/row-snapshot';

export function sameRows(left: Rows | undefined, right: Rows | undefined): boolean {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every(
    (row, i) =>
      row === right[i] ||
      (row.length === right[i]?.length &&
        row.length <= 4096 &&
        row.every((value, j) => Object.is(value, right[i][j])))
  );
}
export { publishRowSnapshot } from '../data/data-accessor/row-snapshot';
