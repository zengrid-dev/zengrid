import type { FilterCondition } from '../../types';

/**
 * Compiled filter predicate
 */
export type FilterPredicate<T = any> = (value: T) => boolean;

/**
 * FilterCompiler - Compiles filter conditions to optimized predicates
 *
 * Converts declarative filter conditions into efficient predicate functions.
 * Supports caching for performance.
 *
 * @example
 * ```typescript
 * const compiler = new FilterCompiler();
 *
 * // Compile single condition
 * const predicate = compiler.compile({
 *   operator: 'contains',
 *   value: 'search',
 * });
 *
 * predicate('test search string'); // true
 * predicate('no match'); // false
 *
 * // Compile multiple conditions (AND)
 * const multiPredicate = compiler.compileMultiple(
 *   [
 *     { operator: 'greaterThan', value: 10 },
 *     { operator: 'lessThan', value: 100 },
 *   ],
 *   'AND'
 * );
 *
 * multiPredicate(50); // true
 * multiPredicate(5); // false
 * ```
 */
export class FilterCompiler {
  private cache: Map<string, FilterPredicate> = new Map();

  /**
   * Compile a filter condition to a predicate function
   * @param condition - Filter condition
   * @returns Compiled predicate function
   */
  compile<T = any>(condition: FilterCondition): FilterPredicate<T> {
    const cacheKey = this.getCacheKey(condition);

    // Check cache
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    // Compile predicate
    const predicate = this.compilePredicate(condition);

    // Cache it
    this.cache.set(cacheKey, predicate);

    return predicate;
  }

  /**
   * Compile multiple conditions with logic operator
   * @param conditions - Array of filter conditions
   * @param logic - Logic operator ('AND' or 'OR')
   * @returns Combined predicate function
   */
  compileMultiple<T = any>(
    conditions: FilterCondition[],
    logic: 'AND' | 'OR' = 'AND'
  ): FilterPredicate<T> {
    const predicates = conditions.map((c) => this.compile(c));

    if (logic === 'AND') {
      return (value: T) => predicates.every((p) => p(value));
    } else {
      return (value: T) => predicates.some((p) => p(value));
    }
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Compile a single predicate
   */
  private compilePredicate(condition: FilterCondition): FilterPredicate {
    const { operator, value, caseSensitive } = condition;
    // Text operators fold case by default; `caseSensitive: true` opts into exact
    // case. Number/date columns pass non-string values, which stay untouched.
    const fold = (input: any): string =>
      caseSensitive ? String(input) : String(input).toLowerCase();

    switch (operator) {
      case 'equals':
        // Strings compare case-foldably (consistent with contains); non-strings
        // keep strict identity so number/date equality is unchanged.
        if (typeof value === 'string') {
          const target = fold(value);
          return (val: any) => val != null && fold(val) === target;
        }
        // A `bigint` filter value (from a `filterType: 'bigint'` popup) compares
        // by arbitrary-precision integer so 64-bit IDs stored as bigint/number/
        // string all match without `Number()` collision.
        if (typeof value === 'bigint') {
          return (val: any) => compareBigInt(val, value) === 0;
        }
        return (val: any) => val === value;

      case 'notEquals':
        if (typeof value === 'string') {
          const target = fold(value);
          return (val: any) => val == null || fold(val) !== target;
        }
        if (typeof value === 'bigint') {
          // Non-integer cells (null, floats, text) are "not equal" to the target.
          return (val: any) => compareBigInt(val, value) !== 0;
        }
        return (val: any) => val !== value;

      case 'contains':
        return (val: any) => {
          if (val == null) return false;
          return fold(val).includes(fold(value));
        };

      case 'notContains':
        return (val: any) => {
          if (val == null) return true;
          return !fold(val).includes(fold(value));
        };

      case 'startsWith':
        return (val: any) => {
          if (val == null) return false;
          return fold(val).startsWith(fold(value));
        };

      case 'endsWith':
        return (val: any) => {
          if (val == null) return false;
          return fold(val).endsWith(fold(value));
        };

      case 'greaterThan':
        if (typeof value === 'bigint') {
          return (val: any) => {
            const cmp = compareBigInt(val, value);
            return cmp !== null && cmp > 0;
          };
        }
        return (val: any) => {
          if (val == null) return false;
          const numVal = Number(val);
          const numFilter = Number(value);
          // Validate both conversions succeeded
          if (isNaN(numVal) || isNaN(numFilter)) return false;
          return numVal > numFilter;
        };

      case 'lessThan':
        if (typeof value === 'bigint') {
          return (val: any) => {
            const cmp = compareBigInt(val, value);
            return cmp !== null && cmp < 0;
          };
        }
        return (val: any) => {
          if (val == null) return false;
          const numVal = Number(val);
          const numFilter = Number(value);
          // Validate both conversions succeeded
          if (isNaN(numVal) || isNaN(numFilter)) return false;
          return numVal < numFilter;
        };

      case 'greaterThanOrEqual':
        if (typeof value === 'bigint') {
          return (val: any) => {
            const cmp = compareBigInt(val, value);
            return cmp !== null && cmp >= 0;
          };
        }
        return (val: any) => {
          if (val == null) return false;
          const numVal = Number(val);
          const numFilter = Number(value);
          // Validate both conversions succeeded
          if (isNaN(numVal) || isNaN(numFilter)) return false;
          return numVal >= numFilter;
        };

      case 'lessThanOrEqual':
        if (typeof value === 'bigint') {
          return (val: any) => {
            const cmp = compareBigInt(val, value);
            return cmp !== null && cmp <= 0;
          };
        }
        return (val: any) => {
          if (val == null) return false;
          const numVal = Number(val);
          const numFilter = Number(value);
          // Validate both conversions succeeded
          if (isNaN(numVal) || isNaN(numFilter)) return false;
          return numVal <= numFilter;
        };

      case 'blank':
        return (val: any) => val == null || String(val).trim() === '';

      case 'notBlank':
        return (val: any) => val != null && String(val).trim() !== '';

      case 'between':
        // Expects value to be [min, max] array
        return (val: any) => {
          if (val == null || !Array.isArray(value) || value.length !== 2) return false;
          // A bigint bound switches to arbitrary-precision integer range checks.
          if (typeof value[0] === 'bigint' || typeof value[1] === 'bigint') {
            const lo = compareBigInt(val, value[0]);
            const hi = compareBigInt(val, value[1]);
            return lo !== null && hi !== null && lo >= 0 && hi <= 0;
          }
          const numVal = Number(val);
          const min = Number(value[0]);
          const max = Number(value[1]);
          if (isNaN(numVal) || isNaN(max) || isNaN(min)) return false;
          return numVal >= min && numVal <= max;
        };

      case 'in':
        // Expects value to be an array
        return (val: any) => {
          if (!Array.isArray(value)) return false;
          return value.includes(val);
        };

      case 'notIn':
        // Expects value to be an array
        return (val: any) => {
          if (!Array.isArray(value)) return true;
          return !value.includes(val);
        };

      case 'regex': {
        // Compile once with safe limits and respect `caseSensitive`.
        const pattern = String(value);
        if (
          pattern.length > MAX_REGEX_PATTERN_LENGTH ||
          NESTED_QUANTIFIER_RE.test(pattern) ||
          BACKREF_RE.test(pattern)
        ) {
          console.warn(`Unsafe regex pattern rejected: ${pattern.slice(0, 64)}`);
          return () => false;
        }
        let regex: RegExp;
        try {
          regex = new RegExp(pattern, caseSensitive ? '' : 'i');
        } catch (err) {
          console.warn(`Invalid regex pattern: ${value}`, err);
          return () => false;
        }
        return (val: any) => {
          if (val == null) return false;
          return regex.test(String(val));
        };
      }

      default:
        console.warn(`Unknown filter operator: ${operator}`);
        return () => true;
    }
  }

  /**
   * Generate cache key for condition
   */
  private getCacheKey(condition: FilterCondition): string {
    return `${condition.operator}:${condition.caseSensitive ? 'cs' : 'ci'}:${serializeCacheValue(condition.value)}`;
  }
}

/**
 * Serialize a condition value for the compile cache key. Plain `JSON.stringify`
 * throws on `bigint`, so bigint values (and bigints nested in a `between` array)
 * are written as a `123n` token.
 */
function serializeCacheValue(value: unknown): string {
  return JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? `${val}n` : val));
}

/**
 * Compare two values as arbitrary-precision integers, returning a negative,
 * zero, or positive number like a sort comparator — or `null` when either side
 * isn't an integer. A `bigint`, an integer `number`, and an integer numeric
 * string all convert; floats, `null`/`undefined`, and non-numeric text yield
 * `null`. This lets `filterType: 'bigint'` columns compare 64-bit IDs without
 * the precision loss `Number()` incurs past `Number.MAX_SAFE_INTEGER`.
 */
function compareBigInt(a: unknown, b: unknown): number | null {
  const ba = toBigInt(a);
  const bb = toBigInt(b);
  if (ba === null || bb === null) return null;
  return ba < bb ? -1 : ba > bb ? 1 : 0;
}

function toBigInt(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return Number.isInteger(value) ? BigInt(value) : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return /^[+-]?\d+$/.test(trimmed) ? BigInt(trimmed) : null;
  }
  return null;
}

const MAX_REGEX_PATTERN_LENGTH = 256;
// Reject nested quantifiers such as (a+)+, (a*)+, (a{2,}){2,} and backreferences
// that can trigger catastrophic backtracking on ordinary inputs.
const NESTED_QUANTIFIER_RE =
  /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+(?:,\d*)?\})(?:[^()\\]|\\.)*\)\s*[+*{]/;
const BACKREF_RE = /\\[1-9]/;
