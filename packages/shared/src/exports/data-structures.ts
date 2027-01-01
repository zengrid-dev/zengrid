// Data Structures
export { RingBuffer } from '../data-structures/ring-buffer';

export { SparseMatrix } from '../data-structures/sparse-matrix';
export type {
  ReadonlySparseMatrix,
  ISparseMatrix,
  SparseMatrixOptions,
} from '../data-structures/sparse-matrix';

export { PrefixSumArray } from '../data-structures/prefix-sum-array';
export type { IPrefixSumArray, PrefixSumArrayOptions } from '../data-structures/prefix-sum-array';

export { ColumnStore } from '../data-structures/column-store';
export type {
  IColumnStore,
  ColumnStoreOptions,
  ColumnDefinition,
  ColumnType,
  AggregateOperation,
  AggregationResult,
} from '../data-structures/column-store';

export { LRUCache } from '../data-structures/lru-cache';
export type {
  ILRUCache,
  LRUCacheOptions,
  CacheEntry,
  CacheStats,
} from '../data-structures/lru-cache';

export { CommandStack } from '../data-structures/command-stack';
export type {
  ICommandStack,
  ICommand,
  ICommandStackOptions,
} from '../data-structures/command-stack';

export { SegmentTree, AggregationType } from '../data-structures/segment-tree';
export type {
  ISegmentTree,
  SegmentTreeOptions,
  AggregateFunction,
} from '../data-structures/segment-tree';
export { Aggregations, SegmentTreeUtils } from '../data-structures/segment-tree';

export { SkipList } from '../data-structures/skip-list';
export type {
  ISkipList,
  SkipListNode,
  SkipListOptions,
  RangeResult as SkipListRangeResult,
  SkipListStats,
} from '../data-structures/skip-list';
export {
  defaultComparator as skipListDefaultComparator,
  SkipListUtils,
} from '../data-structures/skip-list';

export { DisjointSet } from '../data-structures/disjoint-set';
export type {
  IDisjointSet,
  DisjointSetOptions,
  DisjointSetStats,
} from '../data-structures/disjoint-set';
export { DisjointSetUtils } from '../data-structures/disjoint-set';

export { IndexMap, createIndexMap, createIdentityIndexMap } from '../data-structures/index-map';
export type {
  IIndexMap,
  IndexMapEntry,
  IndexMapOptions,
  ViewIndexMap,
  ViewIndexMapOptions,
} from '../data-structures/index-map';

export { IntervalTree } from '../data-structures/interval-tree';
export type {
  IIntervalTree,
  Interval,
  IntervalData,
  IntervalTreeOptions,
} from '../data-structures/interval-tree';
export { IntervalUtils } from '../data-structures/interval-tree';

export { RTree } from '../data-structures/rtree';
export type {
  IRTree,
  RTreeData,
  RTreeOptions,
  RTreeSearchResult,
  RTreeStats,
  Rectangle as RTreeRectangle,
} from '../data-structures/rtree';

export { Trie } from '../data-structures/trie';
export type { ITrie, ITrieNode, TrieOptions, TrieSearchResult } from '../data-structures/trie';

export { DependencyGraph } from '../data-structures/dependency-graph';
export type {
  IDependencyGraph,
  NodeId,
  Dependency,
  DependencyGraphOptions,
  TopologicalSortResult,
  GraphStats,
} from '../data-structures/dependency-graph';

export { SuffixArray } from '../data-structures/suffix-array';
export type {
  ISuffixArray,
  SuffixArrayOptions,
  SuffixSearchResult,
  SuffixArrayStats,
} from '../data-structures/suffix-array';
