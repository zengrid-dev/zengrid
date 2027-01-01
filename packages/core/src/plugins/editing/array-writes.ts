export { copyEditRow } from '../../data/data-accessor/row-snapshot';
/** A backing row must accept every slot before publishing a batch to the engine. */
export function writableSlot(row: unknown[], slot: number): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(row, slot);
  if (descriptor) return descriptor.writable === true;
  return (
    Object.isExtensible(row) &&
    (slot < row.length || Object.getOwnPropertyDescriptor(row, 'length')?.writable === true)
  );
}

export function canCommitDraft(
  target: unknown,
  draft: unknown,
  changes: readonly { slot?: number; dataCol: number }[]
) {
  return (
    draft === target ||
    !Array.isArray(target) ||
    changes.every((change) => writableSlot(target, change.slot ?? change.dataCol))
  );
}
