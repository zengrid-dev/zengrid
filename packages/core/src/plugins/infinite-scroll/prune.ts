import type { GridStore } from '../../reactive/types';
export function shiftRowStoreAfterPrune(
  store: GridStore,
  rowsRemoved: number,
  prunedHeight: number
): void {
  if (rowsRemoved <= 0) return;

  const currentTop = store.get('scroll.top') as number | undefined;
  if (typeof currentTop === 'number') {
    store.set('scroll.top', Math.max(0, currentTop - prunedHeight));
  }

  const ranges = store.get('selection.ranges') as
    | Array<{
        startRow: number;
        endRow: number;
        startCol: number;
        endCol: number;
      }>
    | undefined;
  if (Array.isArray(ranges)) {
    const shifted = [];
    for (let i = 0; i < ranges.length; i++) {
      const r = ranges[i];
      if (r.endRow < rowsRemoved) continue;
      shifted.push({
        ...r,
        startRow: Math.max(0, r.startRow - rowsRemoved),
        endRow: r.endRow - rowsRemoved,
      });
    }
    store.set('selection.ranges', shifted);
  }

  const active = store.get('selection.active') as { row: number; col: number } | null | undefined;
  if (active) {
    store.set(
      'selection.active',
      active.row < rowsRemoved ? null : { ...active, row: active.row - rowsRemoved }
    );
  }

  const editing = store.get('editing.active') as { row: number; col: number } | null | undefined;
  if (editing) {
    store.set(
      'editing.active',
      editing.row < rowsRemoved ? null : { ...editing, row: editing.row - rowsRemoved }
    );
  }
}
