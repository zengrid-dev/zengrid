/** Generic binary min-heap: O(log n) push/pop, O(1) peek. */
export class MinHeap<T> {
  private items: T[] = [];
  constructor(private readonly score: (item: T) => number) {}

  get size(): number {
    return this.items.length;
  }

  peek(): T | undefined {
    return this.items[0];
  }

  push(item: T): void {
    this.items.push(item);
    let i = this.items.length - 1;
    const s = this.score(item);
    while (i > 0) {
      const p = (i - 1) >>> 1;
      if (this.score(this.items[p]) <= s) break;
      const tmp = this.items[p];
      this.items[p] = this.items[i];
      this.items[i] = tmp;
      i = p;
    }
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const n = this.items.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && this.score(this.items[l]) < this.score(this.items[smallest])) smallest = l;
        if (r < n && this.score(this.items[r]) < this.score(this.items[smallest])) smallest = r;
        if (smallest === i) break;
        const tmp = this.items[i];
        this.items[i] = this.items[smallest];
        this.items[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}
