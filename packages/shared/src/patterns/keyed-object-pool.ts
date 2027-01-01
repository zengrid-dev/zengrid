import { ObjectPool, type ObjectPoolOptions, type ObjectPoolStats } from './object-pool';

/**
 * Keyed object pool - maintains mapping of keys to pooled objects.
 */
export class KeyedObjectPool<T, K = string> {
  private readonly pool: ObjectPool<T>;
  private readonly keyMap = new Map<K, T>();

  constructor(
    factory: () => T,
    reset: (obj: T) => void,
    options: ObjectPoolOptions<T> = {},
    destroy?: (obj: T) => void
  ) {
    this.pool = new ObjectPool(factory, reset, options, destroy);
  }

  acquire(key: K): T {
    const existing = this.keyMap.get(key);
    if (existing !== undefined) {
      return existing;
    }

    const obj = this.pool.acquire();
    this.keyMap.set(key, obj);
    return obj;
  }

  release(key: K): void {
    const obj = this.keyMap.get(key);
    if (obj === undefined) return;

    this.keyMap.delete(key);
    this.pool.release(obj);
  }

  releaseExcept(activeKeys: Set<K>): void {
    const keysToRelease: K[] = [];
    for (const key of this.keyMap.keys()) {
      if (!activeKeys.has(key)) {
        keysToRelease.push(key);
      }
    }
    for (const key of keysToRelease) {
      this.release(key);
    }
  }

  has(key: K): boolean {
    return this.keyMap.has(key);
  }

  get(key: K): T | undefined {
    return this.keyMap.get(key);
  }

  prewarm(count: number): void {
    this.pool.prewarm(count);
  }

  size(): number {
    return this.pool.size();
  }

  get stats(): ObjectPoolStats {
    return this.pool.stats;
  }

  getStats(): ObjectPoolStats {
    return this.pool.getStats();
  }

  clear(): void {
    this.keyMap.clear();
    this.pool.clear();
  }

  destroy(): void {
    this.keyMap.clear();
    this.pool.destroy();
  }
}
