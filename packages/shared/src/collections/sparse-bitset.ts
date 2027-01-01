import { popCount32 } from './bitset';

const PAGE_BITS = 4096;
const PAGE_SHIFT = 12;
const PAGE_MASK = PAGE_BITS - 1;
const PAGE_WORDS = PAGE_BITS >>> 5; // 128 Uint32 words = 512 bytes/page

function getPageIndex(index: number): number {
  return index <= 0xffffffff ? index >>> PAGE_SHIFT : Math.floor(index / PAGE_BITS);
}

/**
 * SparseBitSet — Paged Uint32Array bitset for multi-million-row sparse masks.
 * Allocates 512-byte pages on demand and frees pages when all bits are cleared.
 * Supports all non-negative safe integers [0, Number.MAX_SAFE_INTEGER] without 32-bit wrap.
 */
export class SparseBitSet {
  private pages = new Map<number, Uint32Array>();

  private assertIndex(index: number): void {
    if (!Number.isSafeInteger(index) || index < 0) {
      throw new RangeError(
        `SparseBitSet index must be a non-negative safe integer, got ${index}`
      );
    }
  }

  get pageCount(): number {
    return this.pages.size;
  }

  get(index: number): boolean {
    this.assertIndex(index);
    const page = this.pages.get(getPageIndex(index));
    if (!page) return false;
    const offset = index & PAGE_MASK;
    return (page[offset >>> 5] & (1 << (offset & 31))) !== 0;
  }

  set(index: number): void {
    this.assertIndex(index);
    const pageIdx = getPageIndex(index);
    let page = this.pages.get(pageIdx);
    if (!page) {
      page = new Uint32Array(PAGE_WORDS);
      this.pages.set(pageIdx, page);
    }
    const offset = index & PAGE_MASK;
    page[offset >>> 5] |= 1 << (offset & 31);
  }

  clear(index: number): void {
    this.assertIndex(index);
    const pageIdx = getPageIndex(index);
    const page = this.pages.get(pageIdx);
    if (!page) return;
    const offset = index & PAGE_MASK;
    const wordIdx = offset >>> 5;
    const prev = page[wordIdx];
    const next = prev & ~(1 << (offset & 31));
    if (next === prev) return;
    page[wordIdx] = next;
    if (next === 0 && isZeroPage(page)) {
      this.pages.delete(pageIdx);
    }
  }

  setValue(index: number, value: boolean): void {
    if (value) this.set(index);
    else this.clear(index);
  }

  toggle(index: number): boolean {
    if (this.get(index)) {
      this.clear(index);
      return false;
    }
    this.set(index);
    return true;
  }

  hasAny(): boolean {
    return this.pages.size > 0;
  }

  popCount(): number {
    let count = 0;
    for (const page of this.pages.values()) {
      for (let i = 0; i < PAGE_WORDS; i++) {
        count += popCount32(page[i]);
      }
    }
    return count;
  }

  clearAll(): void {
    this.pages.clear();
  }

  forEachSetBit(callback: (index: number) => void): void {
    const sortedPages = Array.from(this.pages.keys()).sort((a, b) => a - b);
    for (const pageIdx of sortedPages) {
      const page = this.pages.get(pageIdx)!;
      const pageBase = pageIdx * PAGE_BITS;
      for (let w = 0; w < PAGE_WORDS; w++) {
        let word = page[w];
        const base = pageBase + (w << 5);
        while (word !== 0) {
          const lsb = word & -word;
          callback(base + (31 - Math.clz32(lsb)));
          word ^= lsb;
        }
      }
    }
  }

  toArray(): number[] {
    const result: number[] = [];
    this.forEachSetBit((i) => result.push(i));
    return result;
  }
}

function isZeroPage(page: Uint32Array): boolean {
  for (let i = 0; i < PAGE_WORDS; i++) {
    if (page[i] !== 0) return false;
  }
  return true;
}
