/** Preserve array length and caller-private data without walking huge gaps. */
export function copyEditRow(row: unknown[], mapped?: readonly number[]): unknown[] {
  if (!mapped || row.length <= mapped.length * 2) return row.slice();
  const copy: unknown[] = [];
  copy.length = row.length;
  for (const key of Object.keys(row)) {
    const i = Number(key);
    if (Number.isInteger(i) && i >= 0 && i < row.length && String(i) === key) copy[i] = row[i];
  }
  return copy;
}

const ownedRows = new WeakMap<unknown[], WeakSet<unknown[]>>();

/** Own the outer list immediately. Core editors, clipboard, fill and history
 * detach individual rows before writing. Nested cell objects remain shared. */
export function createRowSnapshot(rows: readonly (readonly unknown[])[]): unknown[][] {
  const snapshot = rows.slice() as unknown[][];
  ownedRows.set(snapshot, new WeakSet());
  return snapshot;
}

/** Legacy setData arrays keep their mutable semantics. Weak keys survive
 * in-place pruning and reordering without retaining evicted batches. */
export function prepareRowWrite(data: unknown[], index: number): void {
  const owned = ownedRows.get(data);
  if (!owned) return;
  const row = data[index];
  if (!Array.isArray(row) || owned.has(row) || Object.isFrozen(row)) return;
  const copy = row.length <= 4096 ? row.slice() : copyEditRow(row, []);
  owned.add(copy);
  data[index] = copy;
}

/** Publish in O(rows), without visiting cells. Both sides now share each row
 * until the next Core write, including history replay and clipboard batches. */
export function publishRowSnapshot(rows: unknown[][]): unknown[][] {
  ownedRows.set(rows, new WeakSet());
  return rows.slice();
}
