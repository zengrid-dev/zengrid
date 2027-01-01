import type { ColumnDef } from '../../types/column';
import type { ColumnConstraints, ColumnState } from './types';

export const defaultConstraints: Readonly<ColumnConstraints> = { minWidth: 50, maxWidth: 1000 };

export function clampWidth(width: number, bounds: ColumnConstraints): number {
  return Math.max(bounds.minWidth, Math.min(width, bounds.maxWidth));
}

/** Allocate IDs against both explicit and auto-generated IDs in the new schema. */
export function initialColumn(
  definition: ColumnDef,
  index: number,
  existing: ReadonlyMap<string, ColumnConstraints>
): { state: ColumnState; constraints: ColumnConstraints } {
  let id = definition.id ?? `col-${index}`;
  let candidate = index;
  while (existing.has(id)) id = `col-${candidate++}`;
  const width = definition.width ?? 100;
  const constraints = {
    minWidth: definition.minWidth ?? defaultConstraints.minWidth,
    maxWidth: definition.maxWidth ?? defaultConstraints.maxWidth,
  };
  return {
    constraints,
    state: {
      id,
      dataIndex: index,
      field: definition.field,
      width,
      actualWidth: clampWidth(width, constraints),
      visible: true,
      pinned: null,
      order: index,
      groupId: null,
      definition,
    },
  };
}
