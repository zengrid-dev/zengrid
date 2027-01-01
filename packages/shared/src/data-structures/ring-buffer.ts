/**
 * RingBuffer — Fixed-size circular buffer with O(1) push, pop, get, newest, oldest.
 */
export class RingBuffer<T> {
  private buffer: Array<T | undefined>;
  private head = 0;
  private tail = 0;
  private count = 0;

  constructor(private readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('RingBuffer capacity must be > 0');
    }
    this.buffer = new Array<T | undefined>(capacity);
  }

  /** Push item to newest end (O(1)). Auto-evicts oldest if full. */
  push(item: T): void {
    this.buffer[this.tail] = item;
    this.tail = (this.tail + 1) % this.capacity;

    if (this.count < this.capacity) {
      this.count++;
    } else {
      this.head = (this.head + 1) % this.capacity;
    }
  }

  /** Remove and return newest item (O(1)), clearing slot for GC. */
  pop(): T | undefined {
    if (this.count === 0) return undefined;
    this.tail = (this.tail - 1 + this.capacity) % this.capacity;
    const item = this.buffer[this.tail];
    this.buffer[this.tail] = undefined;
    this.count--;
    return item;
  }

  get(index: number): T | undefined {
    if (index < 0 || index >= this.count) return undefined;
    return this.buffer[(this.head + index) % this.capacity];
  }

  newest(): T | undefined {
    if (this.count === 0) return undefined;
    return this.buffer[(this.tail - 1 + this.capacity) % this.capacity];
  }

  oldest(): T | undefined {
    if (this.count === 0) return undefined;
    return this.buffer[this.head];
  }

  toArray(): T[] {
    const result = new Array<T>(this.count);
    for (let i = 0; i < this.count; i++) {
      result[i] = this.buffer[(this.head + i) % this.capacity] as T;
    }
    return result;
  }

  size(): number {
    return this.count;
  }

  isEmpty(): boolean {
    return this.count === 0;
  }

  isFull(): boolean {
    return this.count === this.capacity;
  }

  getCapacity(): number {
    return this.capacity;
  }

  clear(): void {
    this.buffer.fill(undefined);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }

  forEach(callback: (item: T, index: number) => void): void {
    for (let i = 0; i < this.count; i++) {
      callback(this.buffer[(this.head + i) % this.capacity] as T, i);
    }
  }

  at(index: number): T {
    if (index < 0 || index >= this.count) {
      throw new Error(`Index ${index} out of bounds for RingBuffer of size ${this.count}`);
    }
    return this.buffer[(this.head + index) % this.capacity] as T;
  }

  set(index: number, item: T): void {
    if (index < 0 || index >= this.count) {
      throw new Error(`Index ${index} out of bounds for RingBuffer of size ${this.count}`);
    }
    this.buffer[(this.head + index) % this.capacity] = item;
  }

  values(): T[] {
    return this.toArray();
  }
}
