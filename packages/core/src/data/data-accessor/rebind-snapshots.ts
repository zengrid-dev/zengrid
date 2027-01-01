import type { DataRow, ZenGridEngine } from '@zengrid/engine';
import type { GridRowInput } from './engine-row';
import type { ColumnBindings } from './column-bindings';

/** Only resident array rows need a fresh projection. Weak keys release remote inputs on eviction. */
export function rebindSnapshots(
  plane: ZenGridEngine['dataPlane'],
  rows: readonly GridRowInput[] | null,
  remote: WeakMap<DataRow, readonly unknown[]>,
  previous: ColumnBindings,
  next: ColumnBindings
): void {
  for (const index of plane.loadedIndices()) {
    const record = plane.getRange(index, index + 1)[0];
    if (!record) continue;
    const raw = rows ? rows[index] : remote.get(record.data);
    if (!Array.isArray(raw)) continue;
    const data = next.toRecord(raw);
    // Unchanged fields retain the engine baseline even when the caller array mirrors a draft.
    for (const field of Object.keys(data)) {
      const old = previous.index(field);
      if (
        old >= 0 &&
        previous.slot(old) === next.slot(next.index(field)) &&
        Object.prototype.hasOwnProperty.call(record.data, field)
      )
        data[field] = record.data[field];
    }
    const updated = plane.setRow(index, data, record.id, record.version);
    if (!rows) remote.set(updated.data, raw);
  }
}
