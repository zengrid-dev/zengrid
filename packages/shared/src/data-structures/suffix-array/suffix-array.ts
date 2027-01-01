import type {
  ISuffixArray,
  SuffixArrayOptions,
  SuffixSearchResult,
  SuffixArrayStats,
} from './suffix-array.interface';
import { buildSuffixArrayManberMyers, buildLcpArrayKasai } from './suffix-array-build';

/**
 * Suffix Array — O(n log n) Manber-Myers construction + O(n) Kasai LCP
 * and O(m log n) substring search. Zero substring allocations during build.
 */
export class SuffixArray implements ISuffixArray {
  private text: string;
  private suffixArray: Int32Array;
  private lcp: Int32Array | null = null;
  private options: Required<SuffixArrayOptions>;

  constructor(text: string, options: SuffixArrayOptions = {}) {
    this.options = {
      caseSensitive: options.caseSensitive ?? false,
      buildLCP: options.buildLCP ?? true,
    };

    this.text = this.options.caseSensitive ? text : text.toLowerCase();
    this.suffixArray = buildSuffixArrayManberMyers(this.text);
    if (this.options.buildLCP) {
      this.lcp = buildLcpArrayKasai(this.text, this.suffixArray);
    }
  }

  search(pattern: string): number[] {
    if (!pattern) return [];
    const normalizedPattern = this.options.caseSensitive ? pattern : pattern.toLowerCase();
    const range = this.findRange(normalizedPattern);
    if (range === null) return [];

    const positions = new Array<number>(range.right - range.left + 1);
    for (let i = range.left; i <= range.right; i++) {
      positions[i - range.left] = this.suffixArray[i];
    }
    return positions.sort((a, b) => a - b);
  }

  searchWithContext(pattern: string, contextLength = 20): SuffixSearchResult[] {
    const positions = this.search(pattern);
    const results: SuffixSearchResult[] = [];
    for (const pos of positions) {
      const start = Math.max(0, pos - contextLength);
      const end = Math.min(this.text.length, pos + pattern.length + contextLength);
      results.push({
        position: pos,
        match: this.text.substring(pos, pos + pattern.length),
        context: this.text.substring(start, end),
      });
    }
    return results;
  }

  count(pattern: string): number {
    if (!pattern) return 0;
    const normalizedPattern = this.options.caseSensitive ? pattern : pattern.toLowerCase();
    const range = this.findRange(normalizedPattern);
    return range === null ? 0 : range.right - range.left + 1;
  }

  contains(pattern: string): boolean {
    if (!pattern) return false;
    const normalizedPattern = this.options.caseSensitive ? pattern : pattern.toLowerCase();
    return this.findRange(normalizedPattern) !== null;
  }

  longestRepeatedSubstring(): string {
    if (!this.lcp) {
      this.lcp = buildLcpArrayKasai(this.text, this.suffixArray);
    }
    let maxLen = 0;
    let maxPos = 0;
    for (let i = 0; i < this.lcp.length; i++) {
      if (this.lcp[i] > maxLen) {
        maxLen = this.lcp[i];
        maxPos = this.suffixArray[i];
      }
    }
    return this.text.substring(maxPos, maxPos + maxLen);
  }

  uniqueSubstrings(length: number): string[] {
    if (length <= 0 || length > this.text.length) return [];
    const substrings = new Set<string>();
    for (let i = 0; i <= this.text.length - length; i++) {
      substrings.add(this.text.substring(i, i + length));
    }
    return Array.from(substrings);
  }

  getStats(): SuffixArrayStats {
    const textBytes = this.text.length * 2;
    const saBytes = this.suffixArray.byteLength;
    const lcpBytes = this.lcp ? this.lcp.byteLength : 0;
    return {
      textLength: this.text.length,
      suffixCount: this.suffixArray.length,
      memoryBytes: textBytes + saBytes + lcpBytes,
      hasLCP: this.lcp !== null,
    };
  }

  clear(): void {
    this.text = '';
    this.suffixArray = new Int32Array(0);
    this.lcp = null;
  }

  /** Zero-allocation prefix comparison against suffix starting at `offset`. */
  private comparePrefix(offset: number, pattern: string): number {
    const n = this.text.length;
    const m = pattern.length;
    const limit = Math.min(m, n - offset);
    for (let i = 0; i < limit; i++) {
      const ca = this.text.charCodeAt(offset + i);
      const cb = pattern.charCodeAt(i);
      if (ca !== cb) return ca < cb ? -1 : 1;
    }
    return limit < m ? -1 : 0;
  }

  private findRange(pattern: string): { left: number; right: number } | null {
    const n = this.suffixArray.length;
    if (n === 0) return null;

    let left = 0;
    let right = n - 1;
    let leftBound = -1;
    while (left <= right) {
      const mid = left + ((right - left) >>> 1);
      const cmp = this.comparePrefix(this.suffixArray[mid], pattern);
      if (cmp >= 0) {
        if (cmp === 0) leftBound = mid;
        right = mid - 1;
      } else {
        left = mid + 1;
      }
    }
    if (leftBound === -1) return null;

    left = leftBound;
    right = n - 1;
    let rightBound = leftBound;
    while (left <= right) {
      const mid = left + ((right - left) >>> 1);
      const cmp = this.comparePrefix(this.suffixArray[mid], pattern);
      if (cmp <= 0) {
        if (cmp === 0) rightBound = mid;
        left = mid + 1;
      } else {
        right = mid - 1;
      }
    }
    return { left: leftBound, right: rightBound };
  }
}
