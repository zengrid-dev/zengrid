/**
 * PoolStats - Object pool statistics tracking with accurate hit/miss accounting.
 * Single source of truth used by `ObjectPool` and `KeyedObjectPool`.
 */
export interface ObjectPoolStats {
  /** Number of objects currently checked out */
  active: number;
  /** Number of objects currently available in pool */
  available: number;
  /** Total live objects managed by pool (active + available) */
  total: number;
  /** Total objects created by factory */
  created: number;
  /** Total acquire() calls */
  acquired: number;
  /** Total release() calls */
  released: number;
  /** Accurate hit rate in [0, 100], unaffected by prewarm() */
  hitRate: number;
  /** Maximum number of available objects retained in pool */
  maxSize: number;
}

export class PoolStatsTracker {
  private createdCount = 0;
  private acquireCount = 0;
  private releaseCount = 0;
  private hitCount = 0;
  private missCount = 0;

  incrementCreated(): void {
    this.createdCount++;
  }

  incrementAcquired(): void {
    this.acquireCount++;
  }

  incrementHit(): void {
    this.hitCount++;
  }

  incrementMiss(): void {
    this.missCount++;
  }

  incrementReleased(): void {
    this.releaseCount++;
  }

  /** Accurate hit rate in [0, 100], unaffected by prewarm(). */
  calculateHitRate(): number {
    const total = this.hitCount + this.missCount;
    if (total === 0) return 0;
    return (this.hitCount / total) * 100;
  }

  getStats(activeCount: number, availableCount: number, maxSize: number): ObjectPoolStats {
    return {
      active: activeCount,
      available: availableCount,
      total: activeCount + availableCount,
      created: this.createdCount,
      acquired: this.acquireCount,
      released: this.releaseCount,
      hitRate: this.calculateHitRate(),
      maxSize,
    };
  }

  reset(): void {
    this.createdCount = 0;
    this.acquireCount = 0;
    this.releaseCount = 0;
    this.hitCount = 0;
    this.missCount = 0;
  }
}
