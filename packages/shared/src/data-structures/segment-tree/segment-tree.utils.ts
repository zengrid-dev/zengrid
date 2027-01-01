/**
 * Predefined aggregation functions and helper utilities for SegmentTree
 */

/**
 * Predefined aggregation functions and identities
 */
export const Aggregations = {
  sum: {
    fn: (a: number, b: number) => a + b,
    identity: 0,
  },
  min: {
    fn: (a: number, b: number) => Math.min(a, b),
    identity: Infinity,
  },
  max: {
    fn: (a: number, b: number) => Math.max(a, b),
    identity: -Infinity,
  },
  gcd: {
    fn: (a: number, b: number) => {
      while (b !== 0) {
        const temp = b;
        b = a % b;
        a = temp;
      }
      return a;
    },
    identity: 0,
  },
  lcm: {
    fn: (a: number, b: number) => {
      const gcd = Aggregations.gcd.fn(a, b);
      return gcd === 0 ? 0 : (a * b) / gcd;
    },
    identity: 1,
  },
  product: {
    fn: (a: number, b: number) => a * b,
    identity: 1,
  },
};

/**
 * Helper functions for segment tree operations
 */
export const SegmentTreeUtils = {
  /**
   * Calculate the tree size needed for array of size n
   */
  getTreeSize(n: number): number {
    // Tree size is at most 4n for a complete binary tree
    return 4 * n;
  },

  /**
   * Check if index is valid
   */
  isValidIndex(index: number, size: number): boolean {
    return index >= 0 && index < size;
  },

  /**
   * Check if range is valid
   */
  isValidRange(left: number, right: number, size: number): boolean {
    return left >= 0 && right < size && left <= right;
  },

  /**
   * Get parent index in tree
   */
  parent(index: number): number {
    return Math.floor((index - 1) / 2);
  },

  /**
   * Get left child index in tree
   */
  leftChild(index: number): number {
    return 2 * index + 1;
  },

  /**
   * Get right child index in tree
   */
  rightChild(index: number): number {
    return 2 * index + 2;
  },

  /**
   * Get the middle point of a range
   */
  mid(left: number, right: number): number {
    return left + ((right - left) >>> 1);
  },
};
