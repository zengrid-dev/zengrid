import type { FilterOperator } from '../../types';
import type { OperatorOption } from './filter-ui-types';

const TEXT_OPERATORS: OperatorOption[] = [
  { value: 'contains', label: 'Contains', valueCount: 1 },
  { value: 'equals', label: 'Equals', valueCount: 1 },
  { value: 'startsWith', label: 'Starts with', valueCount: 1 },
  { value: 'endsWith', label: 'Ends with', valueCount: 1 },
  { value: 'notContains', label: 'Not contains', valueCount: 1 },
  { value: 'notEquals', label: 'Not equals', valueCount: 1 },
  { value: 'blank', label: 'Is blank', valueCount: 0 },
  { value: 'notBlank', label: 'Is not blank', valueCount: 0 },
];

const NUMBER_OPERATORS: OperatorOption[] = [
  { value: 'equals', label: 'Equals', valueCount: 1 },
  { value: 'notEquals', label: 'Not equals', valueCount: 1 },
  { value: 'greaterThan', label: 'Greater than', valueCount: 1 },
  { value: 'greaterThanOrEqual', label: 'Greater than or equal', valueCount: 1 },
  { value: 'lessThan', label: 'Less than', valueCount: 1 },
  { value: 'lessThanOrEqual', label: 'Less than or equal', valueCount: 1 },
  { value: 'between', label: 'Between', valueCount: 2 },
  { value: 'blank', label: 'Is blank', valueCount: 0 },
  { value: 'notBlank', label: 'Is not blank', valueCount: 0 },
];

const DATE_OPERATORS: OperatorOption[] = [
  { value: 'equals', label: 'Equals', valueCount: 1 },
  { value: 'greaterThan', label: 'After', valueCount: 1 },
  { value: 'lessThan', label: 'Before', valueCount: 1 },
  { value: 'between', label: 'Between', valueCount: 2 },
  { value: 'blank', label: 'Is blank', valueCount: 0 },
  { value: 'notBlank', label: 'Is not blank', valueCount: 0 },
];

export function getOperatorsForType(type: string): OperatorOption[] {
  switch (type) {
    case 'number':
    case 'bigint':
      // BigInt columns share the numeric comparison set; only the input parsing
      // differs (see parseInputValue), keeping 64-bit-integer precision.
      return NUMBER_OPERATORS;
    case 'date':
      return DATE_OPERATORS;
    default:
      return TEXT_OPERATORS;
  }
}

/**
 * Narrow and reorder a type's operators to the column's `filterOptions`. Unknown
 * operators are dropped; an empty or absent list leaves the full set untouched
 * (so a typo can never render an operator-less popup).
 */
export function restrictOperators(
  operators: OperatorOption[],
  filterOptions: FilterOperator[] | undefined
): OperatorOption[] {
  if (!filterOptions || filterOptions.length === 0) return operators;
  const picked = filterOptions
    .map((op) => operators.find((candidate) => candidate.value === op))
    .filter((op): op is OperatorOption => op != null);
  return picked.length > 0 ? picked : operators;
}

export function getOperatorValueCount(operator: FilterOperator, type: string): 0 | 1 | 2 {
  return getOperatorsForType(type).find((op) => op.value === operator)?.valueCount ?? 1;
}

export function buildCondition(
  operator: FilterOperator,
  dropdownType: string,
  value: string,
  valueTo: string
): { operator: string; value?: any } {
  const valueCount = getOperatorValueCount(operator, dropdownType);
  if (valueCount === 0) return { operator };
  if (valueCount === 2) {
    return {
      operator,
      value: [parseInputValue(value, dropdownType), parseInputValue(valueTo, dropdownType)],
    };
  }
  return { operator, value: parseInputValue(value, dropdownType) };
}

function parseInputValue(value: string, dropdownType: string): any {
  if (dropdownType === 'number') {
    const num = Number(value);
    return Number.isNaN(num) ? value : num;
  }

  if (dropdownType === 'bigint') {
    const big = parseBigIntInput(value);
    return big === null ? value : big;
  }

  if (dropdownType === 'date') {
    const ts = parseDateInput(value);
    return ts == null ? value : ts;
  }

  return value;
}

/**
 * Parse a native date-input value into a **local-time** timestamp.
 *
 * `<input type="date">` yields `YYYY-MM-DD`, which `Date.parse` reads as UTC
 * midnight. Date columns conventionally store local-midnight timestamps (e.g.
 * `new Date(y, m - 1, d)`, which is what `DateRenderer` draws), so parsing as
 * UTC shifts the filter value by the viewer's timezone offset and makes
 * `equals`/`after`/`before` miss. Parse the calendar parts in local time so the
 * filter value lines up with the stored cell value. Falls back to `Date.parse`
 * for any other shape (e.g. `datetime-local`).
 */
function parseDateInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match) {
    const [, y, m, d] = match;
    return new Date(Number(y), Number(m) - 1, Number(d)).getTime();
  }
  const ts = Date.parse(value);
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Parse a bigint-filter input into a `BigInt`, preserving full precision for
 * 64-bit+ IDs that `Number()` would round. Tolerates digit grouping (commas,
 * spaces, underscores) and a trailing `n`, and keeps an optional leading sign.
 * Returns `null` for anything that isn't an integer so the caller can keep the
 * raw string (which then never matches, rather than throwing).
 */
function parseBigIntInput(value: string): bigint | null {
  const normalized = value.trim().replace(/[,\s_]/g, '').replace(/n$/, '');
  if (!/^[+-]?\d+$/.test(normalized)) return null;
  try {
    return BigInt(normalized);
  } catch {
    return null;
  }
}
