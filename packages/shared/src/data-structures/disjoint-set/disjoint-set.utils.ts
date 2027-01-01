/**
 * Utility functions for Disjoint Set
 */
export const DisjointSetUtils = {
  /**
   * Calculate expected memory usage
   * @param n - Number of elements
   * @returns Estimated memory in bytes
   */
  estimateMemory(n: number): number {
    // parent map + rank map + size map
    const bytesPerEntry = 32; // approximate overhead per map entry
    const maps = 3;
    return n * bytesPerEntry * maps;
  },

  /**
   * Check if operations are effectively O(1)
   * For practical purposes, α(n) ≤ 4 for any realistic n
   */
  inverseAckermann(n: number): number {
    if (n <= 0) return 0;
    if (n === 1) return 1;
    if (n <= 3) return 2;
    if (n <= 7) return 3;
    // For n > 7, α(n) = 4
    // For n > 2^2047 (astronomical number), α(n) = 5
    return 4;
  },

  /**
   * Create a grid coordinate hash function for merged cells
   * Useful for grid applications where elements are [row, col] coordinates
   */
  gridHashFn(element: [number, number]): string {
    return `${element[0]},${element[1]}`;
  },

  /**
   * Create equality function for grid coordinates
   */
  gridEqualityFn(a: [number, number], b: [number, number]): boolean {
    return a[0] === b[0] && a[1] === b[1];
  },
};
