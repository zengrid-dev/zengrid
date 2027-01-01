/**
 * Segment Tree interfaces for ZenGrid
 * Efficiently handles range queries and updates for aggregation operations
 */

/**
 * Aggregation function type
 * Combines two values into one
 */
export type AggregateFunction<T> = (a: T, b: T) => T;

/**
 * Common aggregation operations
 */
export enum AggregationType {
  SUM = 'sum',
  MIN = 'min',
  MAX = 'max',
  GCD = 'gcd',
  LCM = 'lcm',
  PRODUCT = 'product',
  CUSTOM = 'custom',
}

/**
 * Segment Tree interface
 *
 * A tree data structure for storing intervals or segments, allowing for efficient
 * querying and updating of array elements over ranges.
 *
 * Use cases:
 * - Status bar aggregations (sum, min, max of selected cells)
 * - Range statistics (average, count, sum over a range)
 * - Dynamic cumulative calculations
 * - Range minimum/maximum queries
 * - Frequent range updates with queries
 *
 * Performance:
 * - Build: O(n)
 * - Query: O(log n)
 * - Update (point): O(log n)
 * - Update (range): O(log n) with lazy propagation
 * - Space: O(4n) = O(n)
 */
export interface ISegmentTree<T> {
  /**
   * Query the aggregated value over a range [left, right]
   * @param left - Start index (inclusive)
   * @param right - End index (inclusive)
   * @returns Aggregated value over the range
   * @complexity O(log n)
   */
  query(left: number, right: number): T;

  /**
   * Update a single element at index
   * @param index - Index to update
   * @param value - New value
   * @complexity O(log n)
   */
  update(index: number, value: T): void;

  /**
   * Update a range of elements [left, right]
   * @param left - Start index (inclusive)
   * @param right - End index (inclusive)
   * @param value - Value to apply to the range
   * @complexity O(log n) with lazy propagation
   */
  rangeUpdate(left: number, right: number, value: T): void;

  /**
   * Get the value at a specific index
   * @param index - Index to query
   * @returns Value at index
   * @complexity O(log n) or O(1) depending on implementation
   */
  get(index: number): T;

  /**
   * Build or rebuild the tree from new array
   * @param arr - New array of values
   * @complexity O(n)
   */
  build(arr: T[]): void;

  /**
   * Get the entire array
   * @returns Current array values
   * @complexity O(n)
   */
  toArray(): T[];

  /**
   * Find the first index where the aggregate from start meets a condition
   * Useful for binary search on aggregates
   * @param left - Start index
   * @param predicate - Condition to test
   * @returns Index or -1 if not found
   * @complexity O(log^2 n)
   */
  findFirst(left: number, predicate: (value: T) => boolean): number;

  /**
   * Get the size of the underlying array
   */
  readonly size: number;

  /**
   * Get the total aggregated value (entire array)
   */
  readonly total: T;

  /**
   * Get the aggregation type
   */
  readonly aggregationType: AggregationType;
}

/**
 * Options for creating a Segment Tree
 */
export interface SegmentTreeOptions<T> {
  /**
   * Initial array of values
   */
  values?: T[];

  /**
   * Aggregation type (for common operations)
   * If CUSTOM is specified, must provide customAggregate function
   */
  type?: AggregationType;

  /**
   * Custom aggregation function
   * Required if type is CUSTOM
   */
  customAggregate?: AggregateFunction<T>;

  /**
   * Identity value for the aggregation
   * - For SUM: 0
   * - For MIN: Infinity
   * - For MAX: -Infinity
   * - For PRODUCT: 1
   * Must be provided for CUSTOM type
   */
  identity?: T;

  /**
   * Custom range-update applicator for CUSTOM lazy mode.
   * Receives (nodeAggregate, lazyTag, rangeSize) and returns updated aggregate.
   * If omitted for CUSTOM, rangeUpdate updates leaves directly to stay exact.
   */
  customApply?: (nodeValue: T, updateValue: T, rangeSize: number) => T;

  /**
   * Whether to use lazy propagation for range updates
   * @default true
   */
  lazy?: boolean;
}

export { Aggregations, SegmentTreeUtils } from './segment-tree.utils';
