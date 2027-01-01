import { BitSet } from '../../collections/bitset';

/**
 * Bloom Filter backed by BitSet (Uint32Array, 1 bit/slot).
 * Uses exact 32-bit FNV-1a + Murmur3 fmix32 avalanche double hashing
 * (Kirsch-Mitzenmacher theorem) to avoid float precision loss.
 */
export class BloomFilter {
  private bits: BitSet;
  private readonly size: number;
  private readonly hashCount: number;

  constructor(size: number, hashCount: number = 3) {
    if (!Number.isInteger(size) || size <= 0) {
      throw new RangeError(`BloomFilter size must be a positive integer, got ${size}`);
    }
    if (!Number.isInteger(hashCount) || hashCount <= 0) {
      throw new RangeError(`BloomFilter hashCount must be a positive integer, got ${hashCount}`);
    }
    this.size = size;
    this.hashCount = hashCount;
    this.bits = new BitSet(size);
  }

  get byteLength(): number {
    return this.bits.byteLength;
  }

  add(item: string): void {
    const h1 = fnv1a32(item, 2166136261);
    const h2 = fmix32(fnv1a32(item, 0x9e3779b9)) | 1; // Ensure odd stride for coprime coverage
    const m = this.size;
    for (let i = 0; i < this.hashCount; i++) {
      const idx = ((h1 + Math.imul(i, h2)) >>> 0) % m;
      this.bits.set(idx);
    }
  }

  contains(item: string): boolean {
    const h1 = fnv1a32(item, 2166136261);
    const h2 = fmix32(fnv1a32(item, 0x9e3779b9)) | 1;
    const m = this.size;
    for (let i = 0; i < this.hashCount; i++) {
      const idx = ((h1 + Math.imul(i, h2)) >>> 0) % m;
      if (!this.bits.get(idx)) return false;
    }
    return true;
  }

  clear(): void {
    this.bits.clearAll();
  }

  getFalsePositiveRate(itemCount: number): number {
    if (itemCount <= 0) return 0;
    return Math.pow(1 - Math.exp((-this.hashCount * itemCount) / this.size), this.hashCount);
  }

  static optimalSize(itemCount: number, falsePositiveRate: number): number {
    if (itemCount <= 0) return 1;
    const p = Math.min(Math.max(falsePositiveRate, 1e-12), 1 - 1e-12);
    return Math.max(1, Math.ceil(-(itemCount * Math.log(p)) / (Math.LN2 * Math.LN2)));
  }

  static optimalHashCount(bitArraySize: number, itemCount: number): number {
    if (bitArraySize <= 0 || itemCount <= 0) return 1;
    return Math.max(1, Math.round((bitArraySize / itemCount) * Math.LN2));
  }
}

/** Exact 32-bit unsigned FNV-1a using Math.imul (zero IEEE-754 precision loss). */
function fnv1a32(str: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** MurmurHash3 32-bit finalizer for full bit avalanche independence. */
function fmix32(h: number): number {
  let x = h >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}
