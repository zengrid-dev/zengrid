/**
 * BitSet — Dense Uint32Array-backed bit array (1 bit per index).
 * Uses SWAR Hamming weight for O(words) popCount and clz32 for fast iteration.
 */
function assertBitSetSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new RangeError(`BitSet size must be a non-negative safe integer, got ${size}`);
  }
}

function getWordIndex(index: number): number {
  return index <= 0xffffffff ? index >>> 5 : Math.floor(index / 32);
}

function tailMask(rem: number): number {
  return 0xffffffff >>> (32 - rem);
}

export class BitSet {
  private words: Uint32Array;
  private bitLength: number;

  constructor(size: number) {
    assertBitSetSize(size);
    this.bitLength = size;
    this.words = new Uint32Array(Math.ceil(size / 32));
  }

  get length(): number {
    return this.bitLength;
  }

  get byteLength(): number {
    return this.words.byteLength;
  }

  private assertIndex(index: number): void {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.bitLength) {
      throw new RangeError(`BitSet index ${index} out of bounds [0, ${this.bitLength - 1}]`);
    }
  }

  get(index: number): boolean {
    this.assertIndex(index);
    return (this.words[getWordIndex(index)] & (1 << (index & 31))) !== 0;
  }

  set(index: number): void {
    this.assertIndex(index);
    this.words[getWordIndex(index)] |= 1 << (index & 31);
  }

  clear(index: number): void {
    this.assertIndex(index);
    this.words[getWordIndex(index)] &= ~(1 << (index & 31));
  }

  setValue(index: number, value: boolean): void {
    if (value) this.set(index);
    else this.clear(index);
  }

  toggle(index: number): boolean {
    this.assertIndex(index);
    const wordIdx = getWordIndex(index);
    const mask = 1 << (index & 31);
    this.words[wordIdx] ^= mask;
    return (this.words[wordIdx] & mask) !== 0;
  }

  clearAll(): void {
    this.words.fill(0);
  }

  fillAll(): void {
    this.words.fill(0xffffffff);
    const rem = this.bitLength & 31;
    if (rem !== 0 && this.words.length > 0) {
      this.words[this.words.length - 1] = tailMask(rem);
    }
  }

  hasAny(): boolean {
    for (let i = 0; i < this.words.length; i++) {
      if (this.words[i] !== 0) return true;
    }
    return false;
  }

  popCount(): number {
    let count = 0;
    for (let i = 0; i < this.words.length; i++) {
      count += popCount32(this.words[i]);
    }
    return count;
  }

  resize(newSize: number): void {
    assertBitSetSize(newSize);
    const newWordCount = Math.ceil(newSize / 32);
    if (newWordCount !== this.words.length) {
      const next = new Uint32Array(newWordCount);
      next.set(this.words.subarray(0, Math.min(this.words.length, newWordCount)));
      this.words = next;
    }
    if (newSize < this.bitLength) {
      const rem = newSize & 31;
      if (rem !== 0 && this.words.length > 0) {
        this.words[this.words.length - 1] &= tailMask(rem);
      }
    }
    this.bitLength = newSize;
  }

  and(other: BitSet): BitSet {
    return this.combine(other, (a, b) => a & b);
  }

  or(other: BitSet): BitSet {
    return this.combine(other, (a, b) => a | b);
  }

  xor(other: BitSet): BitSet {
    return this.combine(other, (a, b) => a ^ b);
  }

  andNot(other: BitSet): BitSet {
    return this.combine(other, (a, b) => a & ~b);
  }

  clone(): BitSet {
    const copy = new BitSet(this.bitLength);
    copy.words.set(this.words);
    return copy;
  }

  forEachSetBit(callback: (index: number) => void): void {
    for (let w = 0; w < this.words.length; w++) {
      let word = this.words[w];
      const base = w * 32;
      while (word !== 0) {
        const lsb = word & -word;
        callback(base + (31 - Math.clz32(lsb)));
        word ^= lsb;
      }
    }
  }

  toArray(): number[] {
    const indices: number[] = [];
    this.forEachSetBit((i) => indices.push(i));
    return indices;
  }

  private combine(other: BitSet, op: (a: number, b: number) => number): BitSet {
    const size = Math.max(this.bitLength, other.bitLength);
    const out = new BitSet(size);
    for (let i = 0; i < out.words.length; i++) {
      out.words[i] = op(this.words[i] ?? 0, other.words[i] ?? 0) >>> 0;
    }
    const rem = size & 31;
    if (rem !== 0 && out.words.length > 0) {
      out.words[out.words.length - 1] &= tailMask(rem);
    }
    return out;
  }
}

/** SWAR 32-bit Hamming weight (constant-time, zero branches). */
export function popCount32(x: number): number {
  let v = x >>> 0;
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0x3f;
}
