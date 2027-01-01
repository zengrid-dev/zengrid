import { createIndexMap } from '../data/index-map';
import type { IndexMap } from '../data/index-map/index-map.interface';

export interface ViewIndexCache {
  /** Map a source row index to its current view index, or `-1` if filtered out. */
  toViewIndex(sourceRow: number, viewIndices: number[] | null | undefined): number;
  /** Drop the cached reverse map (call after in-place mutation or dataset replace). */
  invalidate(): void;
}

/**
 * Lazily caches a shared {@link ViewIndexMap} for the active `rows.viewIndices`
 * array reference so repeated `source -> view` lookups are O(1) instead of
 * scanning with `Array.prototype.indexOf`.
 */
export function createViewIndexCache(): ViewIndexCache {
  let cachedRef: number[] | null | undefined = undefined;
  let cachedLen = -1;
  let cachedMap: IndexMap | null = null;

  return {
    toViewIndex(sourceRow: number, viewIndices: number[] | null | undefined): number {
      if (!viewIndices) return sourceRow;
      if (viewIndices !== cachedRef || viewIndices.length !== cachedLen || !cachedMap) {
        cachedRef = viewIndices;
        cachedLen = viewIndices.length;
        cachedMap = createIndexMap(viewIndices);
      }
      return cachedMap.toVisualIndex(sourceRow);
    },

    invalidate(): void {
      cachedRef = undefined;
      cachedLen = -1;
      cachedMap = null;
    },
  };
}
