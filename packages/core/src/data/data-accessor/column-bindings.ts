import type { ColumnDef } from '../../types/column';

/** Logical ordinals are stable across display moves. Array slots belong only to stored fields. */
export class ColumnBindings {
  private readonly byField = new Map<string, number>();
  private readonly bySlot = new Map<number, number>();
  private readonly slots: (number | null)[] = [];
  readonly hasGetters: boolean;
  /** Present for custom layouts. Holes in caller arrays are never enumerated. */
  readonly storedSlots?: readonly number[];

  constructor(
    readonly columns: readonly ColumnDef[],
    width?: number
  ) {
    let getters = 0;
    let explicit = false;
    for (let i = 0; i < columns.length; i++) {
      const def = columns[i];
      if (def.field) this.byField.set(def.field, i);
      if (def.valueGetter) getters++;
      const slot = def.sourceIndex;
      if (slot === undefined) continue;
      explicit = true;
      if (slot === null) {
        if (!def.valueGetter) throw new TypeError('sourceIndex: null requires a valueGetter');
      } else {
        if (!Number.isInteger(slot) || slot < 0 || slot >= 0xffffffff) {
          throw new RangeError('sourceIndex must be a valid array index');
        }
        if (this.bySlot.has(slot)) throw new RangeError('Duplicate sourceIndex ' + slot);
        this.bySlot.set(slot, i);
      }
    }
    this.hasGetters = getters !== 0;
    if (!explicit && (!getters || width !== columns.length - getters)) return;

    let next = 0;
    for (let i = 0; i < columns.length; i++) {
      const def = columns[i];
      let slot = def.sourceIndex;
      if (!explicit && def.valueGetter) slot = null;
      if (slot === undefined) {
        while (this.bySlot.has(next)) next++;
        slot = next++;
        this.bySlot.set(slot, i);
      }
      this.slots.push(slot);
    }
    this.storedSlots = Array.from(this.bySlot.keys()).sort((a, b) => a - b);
  }

  /** Project both local and asynchronously loaded positional data through the same bindings. */
  toRecord(row: readonly unknown[]): Record<string, unknown> {
    const record: Record<string, unknown> = Object.create(null);
    if (this.storedSlots) {
      for (const slot of this.storedSlots) {
        if (slot < row.length) record[this.columns[this.bySlot.get(slot)!].field] = row[slot];
      }
    } else {
      for (let i = 0; i < row.length; i++) record[this.columns[i]?.field ?? String(i)] = row[i];
    }
    return record;
  }

  index(field: string): number {
    const mapped = this.byField.get(field);
    if (mapped !== undefined) return mapped;
    const numeric = Number(field);
    return Number.isInteger(numeric) && numeric >= 0 ? numeric : -1;
  }

  slot(index: number): number | null {
    return this.slots[index] === undefined ? index : this.slots[index];
  }

  /** Identity in a plain array. Unmapped slots in a custom layout are private caller data. */
  column(slot: number): number | undefined {
    return this.slots.length === 0 ? slot : this.bySlot.get(slot);
  }
}
