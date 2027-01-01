import type { Comparator } from '../types/common';
import {
  isNullLike,
  normalizeString,
  numbersEqualWithinTolerance,
  toCalendarDayKey,
  type DateCompareMode,
  type NullPolicy,
  type SemanticComparatorOptions,
} from './semantic-helpers';
import { semanticEquals } from './semantic-equals';

export type { NullPolicy, DateCompareMode, SemanticComparatorOptions };
export { isNullLike, semanticEquals };

/** Strict deterministic type rank prevents cross-type false equality (e.g. true vs "false"). */
function typeRank(value: unknown): number {
  if (typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 2;
  if (typeof value === 'bigint') return 3;
  if (value instanceof Date) return 4;
  if (typeof value === 'string') return 5;
  return 6;
}

export function compareSemantic(
  a: unknown,
  b: unknown,
  opts: SemanticComparatorOptions = {}
): number {
  const nullPolicy = opts.nullPolicy ?? 'nulls-last';
  const aNull = isNullLike(a, opts);
  const bNull = isNullLike(b, opts);

  if (aNull && bNull) return 0;
  // nulls-equal treats all null-like values as equal to each other, yet still
  // strictly ordered after non-nulls so sorting remains transitive/antisymmetric.
  if (aNull) return nullPolicy === 'nulls-first' ? -1 : 1;
  if (bNull) return nullPolicy === 'nulls-first' ? 1 : -1;

  if (opts.dateMode === 'calendar-day' && (a instanceof Date || b instanceof Date)) {
    const da = a instanceof Date || typeof a === 'string' ? toCalendarDayKey(a) : null;
    const db = b instanceof Date || typeof b === 'string' ? toCalendarDayKey(b) : null;
    if (da !== null && db !== null) return da < db ? -1 : da > db ? 1 : 0;
  }

  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra - rb;

  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a === b ? 0 : a ? 1 : -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    if (numbersEqualWithinTolerance(a, b, opts)) return 0;
    if (Number.isNaN(a)) return nullPolicy === 'nulls-first' ? -1 : 1;
    if (Number.isNaN(b)) return nullPolicy === 'nulls-first' ? 1 : -1;
    return a < b ? -1 : 1;
  }
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (a instanceof Date && b instanceof Date) {
    if (opts.dateMode === 'calendar-day') {
      const da = toCalendarDayKey(a);
      const db = toCalendarDayKey(b);
      if (da === null && db === null) return 0;
      if (da === null) return nullPolicy === 'nulls-first' ? -1 : 1;
      if (db === null) return nullPolicy === 'nulls-first' ? 1 : -1;
      return da < db ? -1 : da > db ? 1 : 0;
    }
    const ta = a.getTime();
    const tb = b.getTime();
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return nullPolicy === 'nulls-first' ? -1 : 1;
    if (Number.isNaN(tb)) return nullPolicy === 'nulls-first' ? 1 : -1;
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    const sa = normalizeString(a, opts);
    const sb = normalizeString(b, opts);
    if (opts.locale) return sa.localeCompare(sb, opts.locale);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }

  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

export function createSemanticComparator(opts: SemanticComparatorOptions = {}): Comparator<unknown> {
  return (a, b) => compareSemantic(a, b, opts);
}
