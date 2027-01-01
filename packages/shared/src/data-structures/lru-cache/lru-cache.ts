import type { ILRUCache, LRUCacheOptions, CacheEntry, CacheStats } from './lru-cache.interface';
import { LRUNode, LRUList } from './lru-list';

/**
 * LRU Cache — Least Recently Used Cache with O(1) get/set/delete/has and optional TTL.
 */
export class LRUCache<K, V> implements ILRUCache<K, V> {
  private capacity: number;
  private ttl: number;
  private cache = new Map<K, LRUNode<K, V>>();
  private list = new LRUList<K, V>();
  private onEvict?: (key: K, value: V) => void;
  private trackStats: boolean;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private sets = 0;

  constructor(options: LRUCacheOptions<K, V> = {}) {
    this.capacity = options.capacity ?? 1000;
    this.ttl = options.ttl ?? 0;
    this.onEvict = options.onEvict;
    this.trackStats = options.trackStats ?? false;

    if (!Number.isFinite(this.capacity) || this.capacity <= 0) {
      throw new Error('Cache capacity must be greater than 0');
    }
  }

  get(key: K): V | undefined {
    const node = this.cache.get(key);
    if (!node) {
      if (this.trackStats) this.misses++;
      return undefined;
    }
    if (this.isExpired(node)) {
      this.delete(key);
      if (this.trackStats) this.misses++;
      return undefined;
    }
    node.lastAccessedAt = Date.now();
    node.accessCount++;
    this.list.moveToHead(node);
    if (this.trackStats) this.hits++;
    return node.value;
  }

  set(key: K, value: V): void {
    if (this.trackStats) this.sets++;
    const existingNode = this.cache.get(key);
    if (existingNode) {
      const now = Date.now();
      existingNode.value = value;
      existingNode.createdAt = now;
      existingNode.lastAccessedAt = now;
      existingNode.accessCount++;
      this.list.moveToHead(existingNode);
      return;
    }
    const newNode = new LRUNode(key, value);
    this.cache.set(key, newNode);
    this.list.addToHead(newNode);
    if (this.cache.size > this.capacity) {
      this.evictLRU();
    }
  }

  has(key: K): boolean {
    const node = this.cache.get(key);
    if (!node) return false;
    if (this.isExpired(node)) {
      this.delete(key);
      return false;
    }
    return true;
  }

  delete(key: K): boolean {
    const node = this.cache.get(key);
    if (!node) return false;
    this.list.remove(node);
    this.cache.delete(key);
    return true;
  }

  clear(): void {
    this.cache.clear();
    this.list.clear();
    if (this.trackStats) {
      this.hits = 0;
      this.misses = 0;
      this.evictions = 0;
      this.sets = 0;
    }
  }

  size(): number {
    return this.cache.size;
  }

  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      capacity: this.capacity,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
      evictions: this.evictions,
      sets: this.sets,
      memoryBytes: this.cache.size * (50 + 100 + 64),
    };
  }

  keys(): K[] {
    const out: K[] = [];
    let current = this.list.tail;
    while (current) {
      out.push(current.key);
      current = current.prev;
    }
    return out;
  }

  values(): V[] {
    const out: V[] = [];
    let current = this.list.tail;
    while (current) {
      out.push(current.value);
      current = current.prev;
    }
    return out;
  }

  entries(): Array<[K, CacheEntry<V>]> {
    const out: Array<[K, CacheEntry<V>]> = [];
    let current = this.list.tail;
    while (current) {
      out.push([
        current.key,
        {
          value: current.value,
          createdAt: current.createdAt,
          lastAccessedAt: current.lastAccessedAt,
          accessCount: current.accessCount,
        },
      ]);
      current = current.prev;
    }
    return out;
  }

  peek(key: K): V | undefined {
    const node = this.cache.get(key);
    if (!node) return undefined;
    if (this.isExpired(node)) {
      this.delete(key);
      return undefined;
    }
    return node.value;
  }

  resize(newCapacity: number): void {
    if (!Number.isFinite(newCapacity) || newCapacity <= 0) {
      throw new Error('Cache capacity must be greater than 0');
    }
    this.capacity = newCapacity;
    while (this.cache.size > this.capacity) {
      this.evictLRU();
    }
  }

  private isExpired(node: LRUNode<K, V>): boolean {
    if (this.ttl === 0) return false;
    return Date.now() - node.createdAt > this.ttl;
  }

  private evictLRU(): void {
    const evicted = this.list.tail;
    if (!evicted) return;
    this.list.remove(evicted);
    this.cache.delete(evicted.key);
    if (this.trackStats) this.evictions++;
    if (this.onEvict) {
      this.onEvict(evicted.key, evicted.value);
    }
  }
}
