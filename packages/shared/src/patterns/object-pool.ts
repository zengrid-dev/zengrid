import { PoolStatsTracker, type ObjectPoolStats } from './pool-stats';

export type { ObjectPoolStats };

export interface ObjectPoolOptions<T = unknown> {
  /** Initial number of objects to prewarm */
  initialSize?: number;
  /** Maximum number of available objects to keep in pool */
  maxSize?: number;
  /** Optional validator called when reusing a pooled object */
  validate?: (obj: T) => boolean;
}

export interface IObjectPool<T> {
  acquire(): T;
  release(obj: T): void;
  acquireMany(count: number): T[];
  releaseMany(objects: T[]): void;
  releaseAll(): void;
  prewarm(count: number): void;
  size(): number;
  shrink(targetSize: number): void;
  clear(): void;
  destroy(): void;
  getStats(): ObjectPoolStats;
  readonly stats: ObjectPoolStats;
}

/**
 * Canonical generic object pool with prewarm, validation, reset error isolation,
 * and accurate hit/miss statistics (unaffected by prewarm).
 */
export class ObjectPool<T> implements IObjectPool<T> {
  private available: T[] = [];
  private readonly active = new Set<T>();
  private readonly maxSize: number;
  private readonly factory: () => T;
  private readonly resetFn: (obj: T) => void;
  private readonly validateFn?: (obj: T) => boolean;
  private readonly destroyFn?: (obj: T) => void;
  private readonly statsTracker = new PoolStatsTracker();

  constructor(
    factory: () => T,
    reset: (obj: T) => void,
    options: ObjectPoolOptions<T> = {},
    destroy?: (obj: T) => void
  ) {
    this.factory = factory;
    this.resetFn = reset;
    this.validateFn = options.validate;
    this.destroyFn = destroy;
    this.maxSize = options.maxSize ?? 500;

    const initialSize = options.initialSize ?? 0;
    if (initialSize > 0) {
      this.prewarm(initialSize);
    }
  }

  private createNew(): T {
    this.statsTracker.incrementCreated();
    try {
      return this.factory();
    } catch (error) {
      console.error('ObjectPool: Factory error:', error);
      throw error;
    }
  }

  acquire(): T {
    this.statsTracker.incrementAcquired();

    let obj: T;
    if (this.available.length > 0) {
      const candidate = this.available.pop()!;
      if (this.validateFn && !this.validateFn(candidate)) {
        this.statsTracker.incrementMiss();
        this.destroyFn?.(candidate);
        obj = this.createNew();
      } else {
        this.statsTracker.incrementHit();
        obj = candidate;
      }
    } else {
      this.statsTracker.incrementMiss();
      obj = this.createNew();
    }

    this.active.add(obj);
    return obj;
  }

  release(obj: T): void {
    if (!this.active.has(obj)) {
      console.warn('ObjectPool: Attempting to release object that is not active');
      return;
    }

    this.active.delete(obj);
    this.statsTracker.incrementReleased();

    try {
      this.resetFn(obj);
    } catch (error) {
      console.error('ObjectPool: Reset error:', error);
      this.destroyFn?.(obj);
      return;
    }

    if (this.available.length < this.maxSize) {
      this.available.push(obj);
    } else {
      this.destroyFn?.(obj);
    }
  }

  acquireMany(count: number): T[] {
    const objects: T[] = [];
    for (let i = 0; i < count; i++) {
      objects.push(this.acquire());
    }
    return objects;
  }

  releaseMany(objects: T[]): void {
    for (const obj of objects) {
      this.release(obj);
    }
  }

  releaseAll(): void {
    const activeObjects = Array.from(this.active);
    for (const obj of activeObjects) {
      this.release(obj);
    }
  }

  prewarm(count: number): void {
    const target = Math.min(Math.max(0, count), this.maxSize);
    const toCreate = target - this.available.length;
    for (let i = 0; i < toCreate; i++) {
      this.available.push(this.createNew());
    }
  }

  size(): number {
    return this.available.length;
  }

  shrink(targetSize: number): void {
    const clamped = Math.max(0, targetSize);
    while (this.available.length > clamped) {
      const obj = this.available.pop()!;
      this.destroyFn?.(obj);
    }
  }

  clear(): void {
    for (const obj of this.available) {
      this.destroyFn?.(obj);
    }
    this.available = [];

    for (const obj of this.active) {
      this.destroyFn?.(obj);
    }
    this.active.clear();
  }

  destroy(): void {
    this.clear();
    this.statsTracker.reset();
  }

  getStats(): ObjectPoolStats {
    return this.statsTracker.getStats(this.active.size, this.available.length, this.maxSize);
  }

  get stats(): ObjectPoolStats {
    return this.getStats();
  }
}
