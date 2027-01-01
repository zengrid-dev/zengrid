/**
 * Immutable mapping from visual/display indices to source/data indices.
 *
 * Enables non-destructive transformations like sorting and filtering
 * without mutating or duplicating underlying data arrays.
 */
export interface ViewIndexMap {
  /**
   * Get the source/data index for a visual index.
   * @param visualIndex - Visual/display row index
   * @returns Data row index, or -1 if out of bounds
   */
  toDataIndex(visualIndex: number): number;

  /**
   * Get the visual index for a source/data index.
   * @param dataIndex - Original data row index
   * @returns Visual row index, or -1 if filtered out or out of bounds
   */
  toVisualIndex(dataIndex: number): number;

  /**
   * Number of visible rows (after filtering).
   */
  readonly length: number;

  /**
   * Data indices in visual order.
   */
  readonly indices: ReadonlyArray<number>;

  /**
   * Iterate over [visualIndex, dataIndex] pairs.
   */
  [Symbol.iterator](): IterableIterator<[number, number]>;
}

/**
 * Options for creating an identity ViewIndexMap.
 */
export interface ViewIndexMapOptions {
  /** Total number of rows */
  rowCount: number;
}
