import type { GridOptionsChange } from '../reactive/types';
import type { FieldFilterGroup, FieldFilterState } from '../features/filtering/types';

/** Bind saved query ordinals to new definitions by ID first, then by field.
 * Grids without definitions retain positional query indices within bounds. */
export function queryColumnRemap({ previousOptions, currentOptions }: GridOptionsChange) {
  const old = previousOptions.columns ?? [];
  const next = currentOptions.columns ?? [];
  const byId = new Map<string, number>();
  const byField = new Map<string, number>();
  next.forEach(({ id, field }, i) => {
    if (id) byId.set(id, i);
    if (!byField.has(field)) byField.set(field, i);
  });

  function index(i: number): number | undefined {
    const column = old[i];
    if (!column) return i >= 0 && i < currentOptions.colCount ? i : undefined;
    const idMatch = column.id ? byId.get(column.id) : undefined;
    return idMatch ?? byField.get(column.field);
  }

  function models<T extends { column: number }>(items: readonly T[]): T[] {
    const result: T[] = [];
    for (const item of items) {
      const column = index(item.column);
      if (column !== undefined) result.push({ ...item, column });
    }
    return result;
  }

  function fields(state: FieldFilterState): FieldFilterState {
    const known = new Map(old.map(({ field }, i) => [field, i]));
    const active = new Set<string>();
    function prune(group: FieldFilterGroup): FieldFilterGroup | null {
      const conditions = group.conditions.flatMap((condition) => {
        // Backend-only names were never bound to a grid column.
        const oldIndex = known.get(condition.field);
        const mapped = oldIndex === undefined ? undefined : index(oldIndex);
        if (oldIndex !== undefined && mapped === undefined) return [];
        const field = mapped === undefined ? condition.field : next[mapped].field;
        active.add(field);
        return [{ ...condition, field }];
      });
      const groups = group.groups?.map(prune).filter((g): g is FieldFilterGroup => g !== null);
      if (!conditions.length && !groups?.length) return null;
      return { ...group, conditions, groups };
    }
    const root = state.root && prune(state.root);
    return { ...state, root, activeFields: [...active] };
  }

  return { index, models, fields };
}
