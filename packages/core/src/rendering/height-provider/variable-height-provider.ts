import { PrefixSumArray } from '@zengrid/shared';
import type { HeightProvider } from './height-provider.interface';

/**
 * VariableHeightProvider - Variable heights using PrefixSumArray
 *
 * Supports different height for each row using prefix sums for efficient lookup.
 * - O(1) for getHeight, getOffset, getTotalHeight
 * - O(log n) for findIndexAtOffset (binary search)
 * - O(n) for setHeight (updates all prefix sums after the changed index)
 *
 * @example
 * ```typescript
 * const heights = [30, 40, 50, 30, 60];
 * const provider = new VariableHeightProvider(heights);
 * provider.getHeight(2); // 50
 * provider.getOffset(2); // 70 (30 + 40)
 * provider.findIndexAtOffset(100); // 2
 * ```
 */
export class VariableHeightProvider implements HeightProvider {
  private heights: PrefixSumArray;
  private rawHeights: number[];
  private defaultHeight: number;

  /**
   * Create a variable height provider
   * @param heights - Array of heights for each row
   */
  constructor(heights: number[]) {
    if (heights.some((h) => h < 0)) {
      throw new RangeError('All heights must be non-negative');
    }

    this.rawHeights = heights.slice();
    this.defaultHeight = 30;
    this.heights = new PrefixSumArray({ values: this.rawHeights });
  }

  getHeight(index: number): number {
    return this.heights.getValue(index);
  }

  getOffset(index: number): number {
    return this.heights.getOffset(index);
  }

  getTotalHeight(): number {
    return this.heights.total;
  }

  findIndexAtOffset(offset: number): number {
    return this.heights.findIndexAtOffset(offset);
  }

  setHeight(index: number, height: number): void {
    if (height < 0) {
      throw new RangeError('Height must be non-negative');
    }
    this.rawHeights[index] = height;
    this.heights.update(index, height);
  }

  setRowCount(rowCount: number, defaultHeight?: number): void {
    if (rowCount < 0) {
      throw new RangeError('Row count must be non-negative');
    }
    if (rowCount === this.rawHeights.length) return;
    if (rowCount < this.rawHeights.length) {
      this.rawHeights.length = rowCount;
    } else {
      const fill = defaultHeight ?? this.defaultHeight;
      if (fill < 0) throw new RangeError('Height must be non-negative');
      while (this.rawHeights.length < rowCount) {
        this.rawHeights.push(fill);
      }
    }
    this.heights = new PrefixSumArray({ values: this.rawHeights });
  }

  get length(): number {
    return this.heights.length;
  }
}
