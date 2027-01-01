/**
 * ZenGrid Shared Package
 * Reusable algorithms and data structures
 *
 * @packageDocumentation
 */

// Data Structures
export * from './exports/data-structures';

// Algorithms
export { binarySearch, binarySearchLeft, binarySearchRight } from './algorithms/search';
export type { BinarySearchOptions, BinarySearchResult } from './algorithms/search';

export { detectSequence, generateSequence, autofill } from './algorithms/pattern';
export type { SequenceType, SequencePattern } from './algorithms/pattern';

export { BloomFilter } from './algorithms/filter';

export {
  timsort,
  timsortIndices,
  numericComparator,
  stringComparator,
  dateComparator,
  booleanComparator,
  autoComparator,
  reverseComparator,
  chainComparators,
} from './algorithms/sorting';
export type { StringComparatorOptions } from './algorithms/sorting';

export {
  dfs,
  dfsPath,
  hasCycle,
  stronglyConnectedComponents,
  bfs,
  bfsShortestPath,
  nodesAtDistance,
  connectedComponent,
  allConnectedComponents,
} from './algorithms/graph';
export type { AdjacencyList, WeightedEdge, DFSOptions, BFSOptions, PathResult } from './algorithms/graph';

// Layer-0 Collections, Canonical Keys & Semantic Comparators
export { BitSet, popCount32 } from './collections/bitset';
export { SparseBitSet } from './collections/sparse-bitset';
export { MinHeap } from './collections/min-heap';
export { PagedChunkStore } from './collections/paged-chunk-store';
export type { PagedChunkStoreOptions, PagedChunkStoreStats } from './collections/paged-chunk-store';
export { canonicalKey, encodeCompositeKey } from './keys/canonical-key-encoder';
export {
  isNullLike,
  compareSemantic,
  semanticEquals,
  createSemanticComparator,
} from './comparators/semantic-comparators';
export type {
  NullPolicy,
  DateCompareMode,
  SemanticComparatorOptions,
} from './comparators/semantic-comparators';

// Types
export type {
  Comparator,
  Predicate,
  EqualityFn,
  HashFn,
  Range,
  Rectangle,
  Point,
  BoundingBox,
} from './types';

// Utilities
export { debounce, throttle, createRAFBatchScheduler, delay, timeout } from './utils/timing';
export type {
  DebounceOptions,
  DebouncedFunction,
  ThrottleOptions,
  ThrottledFunction,
  RAFBatchScheduler,
} from './utils/timing.interface';

// Patterns
export {
  EventEmitter,
  Subject,
  StateMachine,
  BaseCoordinator,
  Factory,
  SingletonFactory,
  Mediator,
  MediatedComponent,
  EventMediator,
  ObjectPool,
  KeyedObjectPool,
  resolveOperationMode,
  OperationModeManager,
} from './patterns';

export type {
  IEventEmitter,
  IObserver,
  ISubject,
  IStateMachine,
  StateMachineOptions,
  TransitionHandler,
  ICoordinator,
  IFactory,
  IMediator,
  IObjectPool,
  ObjectPoolOptions,
  ObjectPoolStats,
  OperationMode,
  ResolvedOperationMode,
  OperationModeConfig,
} from './patterns';

// Reactive Patterns (for scalable performance with 1000s of elements)
export { ReactiveState, BatchProcessor } from './reactive';

export type { StateSubscriber, BatchProcessorOptions } from './reactive';

// Version (matches package.json)
export const VERSION = '1.3.0';
