import { normalizeSortState } from '../features/sorting/sort-request';
import type { SortState } from '../types';

export function toggleSortState(
  currentState: SortState[],
  column: number,
  enableMultiSort: boolean,
  additive: boolean
): SortState[] {
  const nextState = currentState.map((entry) => ({ ...entry }));

  if (!enableMultiSort || !additive) {
    const existing = nextState.find((entry) => entry.column === column);

    if (existing) {
      if (existing.direction === 'asc') {
        return [{ column, direction: 'desc' }];
      }
      return [];
    }

    return [{ column, direction: 'asc' }];
  }

  const existingIndex = nextState.findIndex((entry) => entry.column === column);
  if (existingIndex >= 0) {
    const existing = nextState[existingIndex];
    if (existing.direction === 'asc') {
      existing.direction = 'desc';
    } else {
      nextState.splice(existingIndex, 1);
    }
  } else {
    nextState.push({
      column,
      direction: 'asc',
      sortIndex: nextState.length,
    });
  }

  return normalizeSortState(nextState);
}
