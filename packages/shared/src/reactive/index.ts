/**
 * @module reactive
 *
 * Pure, DOM-free reactive primitives for high-performance grid features.
 */

export type {
  ISubscriber,
  IReactiveState,
  ISubscriptionManager,
  IBatchManager,
  IObjectPool,
  IObjectPoolOptions,
  IObjectPoolStats,
  IBatchProcessor,
  IBatchProcessorOptions,
} from './interfaces';

export { ReactiveState, type StateSubscriber } from './reactive-state';

export {
  ObjectPool,
  type ObjectPoolOptions,
  type ObjectPoolStats,
} from '../patterns/object-pool';

export { BatchProcessor, type BatchProcessorOptions } from './batch-processor';

export { SubscriptionManager } from './core/subscription-manager';
export { BatchManager } from './core/batch-manager';
export { PoolStatsTracker } from './core/pool-stats';
export { BatchQueue } from './core/batch-queue';
