/**
 * Doubly-linked list node & O(1) list manipulation helpers for LRUCache.
 */
export class LRUNode<K, V> {
  constructor(
    public key: K,
    public value: V,
    public createdAt: number = Date.now(),
    public lastAccessedAt: number = Date.now(),
    public accessCount: number = 0,
    public prev: LRUNode<K, V> | null = null,
    public next: LRUNode<K, V> | null = null
  ) {}
}

export class LRUList<K, V> {
  head: LRUNode<K, V> | null = null;
  tail: LRUNode<K, V> | null = null;

  moveToHead(node: LRUNode<K, V>): void {
    if (node === this.head) return;
    this.remove(node);
    this.addToHead(node);
  }

  addToHead(node: LRUNode<K, V>): void {
    node.prev = null;
    node.next = this.head;
    if (this.head) this.head.prev = node;
    this.head = node;
    if (!this.tail) this.tail = node;
  }

  remove(node: LRUNode<K, V>): void {
    if (node.prev) node.prev.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
  }

  clear(): void {
    this.head = null;
    this.tail = null;
  }
}
