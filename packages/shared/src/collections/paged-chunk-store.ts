import { LRUCache } from '../data-structures/lru-cache';

export interface PagedChunkStoreOptions<T> {
  /** Number of slots per page (default: 256). */
  pageSize?: number;
  /** Maximum unpinned pages kept in LRU cache (default: 64). */
  maxPages?: number;
  /** Called when an unpinned page is evicted from the cache. */
  onEvictPage?: (pageIndex: number, page: Array<T | undefined>) => void;
}

export interface PagedChunkStoreStats {
  pageSize: number;
  maxPages: number;
  cachedPages: number;
  pinnedPages: number;
  loadedSlots: number;
}

/**
 * PagedChunkStore — Sparse chunked storage with LRU eviction and page pinning.
 *
 * Replaces dense `new Array(totalRows)` allocations so multi-million-row grids
 * only hold visible/recent pages in memory. Pinned pages (e.g. pages with
 * pending unsaved edits) bypass LRU eviction until unpinned.
 */
export class PagedChunkStore<T> {
  readonly pageSize: number;
  readonly maxPages: number;
  private cache: LRUCache<number, Array<T | undefined>>;
  private pinned = new Map<number, Array<T | undefined>>();

  constructor(options: PagedChunkStoreOptions<T> = {}) {
    this.pageSize = options.pageSize ?? 256;
    this.maxPages = options.maxPages ?? 64;

    if (!Number.isInteger(this.pageSize) || this.pageSize <= 0) {
      throw new RangeError(`PagedChunkStore pageSize must be a positive integer, got ${this.pageSize}`);
    }
    if (!Number.isInteger(this.maxPages) || this.maxPages <= 0) {
      throw new RangeError(`PagedChunkStore maxPages must be a positive integer, got ${this.maxPages}`);
    }

    this.cache = new LRUCache<number, Array<T | undefined>>({
      capacity: this.maxPages,
      onEvict: options.onEvictPage,
    });
  }

  private assertIndex(index: number): void {
    if (!Number.isInteger(index) || index < 0) {
      throw new RangeError(`PagedChunkStore index must be a non-negative integer, got ${index}`);
    }
  }

  private locate(index: number): { pageIndex: number; offset: number } {
    this.assertIndex(index);
    const pageIndex = Math.floor(index / this.pageSize);
    return { pageIndex, offset: index - pageIndex * this.pageSize };
  }

  private getExistingPage(pageIndex: number): Array<T | undefined> | undefined {
    const pinnedPage = this.pinned.get(pageIndex);
    if (pinnedPage) return pinnedPage;
    return this.cache.get(pageIndex);
  }

  private ensurePage(pageIndex: number): Array<T | undefined> {
    const existing = this.getExistingPage(pageIndex);
    if (existing) return existing;
    const page = new Array<T | undefined>(this.pageSize);
    this.cache.set(pageIndex, page);
    return page;
  }

  get(index: number): T | undefined {
    const { pageIndex, offset } = this.locate(index);
    const page = this.getExistingPage(pageIndex);
    return page ? page[offset] : undefined;
  }

  set(index: number, value: T): void {
    const { pageIndex, offset } = this.locate(index);
    const page = this.ensurePage(pageIndex);
    page[offset] = value;
  }

  has(index: number): boolean {
    const { pageIndex, offset } = this.locate(index);
    const page = this.getExistingPage(pageIndex);
    return page !== undefined && offset in page;
  }

  delete(index: number): boolean {
    const { pageIndex, offset } = this.locate(index);
    const page = this.getExistingPage(pageIndex);
    if (!page || !(offset in page)) return false;
    delete page[offset];
    return true;
  }

  getPage(pageIndex: number): ReadonlyArray<T | undefined> | undefined {
    this.assertIndex(pageIndex);
    return this.getExistingPage(pageIndex);
  }

  setPage(pageIndex: number, items: ArrayLike<T | undefined>, offset = 0): void {
    this.assertIndex(pageIndex);
    if (!Number.isInteger(offset) || offset < 0 || offset + items.length > this.pageSize) {
      throw new RangeError(
        `setPage range [${offset}, ${offset + items.length}) exceeds pageSize ${this.pageSize}`
      );
    }
    const page = this.ensurePage(pageIndex);
    for (let i = 0; i < items.length; i++) {
      page[offset + i] = items[i];
    }
  }

  pinPage(pageIndex: number): void {
    this.assertIndex(pageIndex);
    if (this.pinned.has(pageIndex)) return;
    const cached = this.cache.peek(pageIndex);
    if (cached) {
      this.cache.delete(pageIndex);
      this.pinned.set(pageIndex, cached);
    } else {
      this.pinned.set(pageIndex, new Array<T | undefined>(this.pageSize));
    }
  }

  unpinPage(pageIndex: number): void {
    const page = this.pinned.get(pageIndex);
    if (!page) return;
    this.pinned.delete(pageIndex);
    this.cache.set(pageIndex, page);
  }

  isPinned(pageIndex: number): boolean {
    return this.pinned.has(pageIndex);
  }

  /** Fetch half-open range [start, end) without allocating unrequested pages. */
  getRange(start: number, end: number): Array<T | undefined> {
    this.assertIndex(start);
    this.assertIndex(end);
    if (end <= start) return [];
    const result = new Array<T | undefined>(end - start);
    let cursor = start;
    while (cursor < end) {
      const pageIndex = Math.floor(cursor / this.pageSize);
      const offset = cursor - pageIndex * this.pageSize;
      const count = Math.min(this.pageSize - offset, end - cursor);
      const page = this.getExistingPage(pageIndex);
      if (page) {
        for (let i = 0; i < count; i++) {
          result[cursor - start + i] = page[offset + i];
        }
      }
      cursor += count;
    }
    return result;
  }

  clear(): void {
    this.cache.clear();
    this.pinned.clear();
  }

  getStats(): PagedChunkStoreStats {
    const cachedPages = this.cache.size();
    const pinnedPages = this.pinned.size;
    return {
      pageSize: this.pageSize,
      maxPages: this.maxPages,
      cachedPages,
      pinnedPages,
      loadedSlots: (cachedPages + pinnedPages) * this.pageSize,
    };
  }
}
