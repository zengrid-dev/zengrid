/**
 * Disjoint Set (Union-Find) with iterative path compression, union by rank,
 * collision-free canonical hashing, SameValueZero default handling,
 * optional custom equalityFn bucket resolution, and safe remove().
 */

import type { IDisjointSet, DisjointSetOptions, DisjointSetStats } from './disjoint-set.interface';
import {
  type HashKey,
  type InternalKey,
  defaultHashFn,
  sameKey,
  matchesElement,
  findRootWithCompression,
  reparentChildren,
  removeKeyFromBucket,
  removeRootKey,
  resolveOrInsertBucketKey,
  unionRoots,
} from './disjoint-set-helpers';

export class DisjointSet<T> implements IDisjointSet<T> {
  private parentKey = new Map<InternalKey, InternalKey>();
  private rank = new Map<InternalKey, number>();
  private setSize = new Map<InternalKey, number>();
  private elementMap = new Map<InternalKey, T>();
  private hashFn: (element: T) => HashKey;
  private equalityFn?: (a: T, b: T) => boolean;
  private buckets?: Map<HashKey, symbol[]>;

  constructor(options: DisjointSetOptions<T> = {}) {
    this.hashFn = options.hashFn || defaultHashFn;
    if (options.equalityFn) {
      this.equalityFn = options.equalityFn;
      this.buckets = new Map();
    }

    if (options.initialElements) {
      for (const element of options.initialElements) {
        this.makeSet(element);
      }
    }
  }

  private lookupByHash(hash: HashKey, element: T): InternalKey | undefined {
    if (!this.equalityFn) {
      return this.parentKey.has(hash) ? hash : undefined;
    }
    const bucket = this.buckets!.get(hash);
    if (!bucket) return undefined;
    for (let i = 0; i < bucket.length; i++) {
      const key = bucket[i];
      if (matchesElement(this.equalityFn, this.elementMap.get(key)!, element)) return key;
    }
    return undefined;
  }

  makeSet(element: T): void {
    const hash = this.hashFn(element);
    let key: InternalKey | undefined;
    if (!this.equalityFn) {
      if (this.parentKey.has(hash)) return;
      key = hash;
    } else {
      key = resolveOrInsertBucketKey(this.buckets!, this.elementMap, this.equalityFn, hash, element);
      if (key === undefined) return;
    }
    this.elementMap.set(key, element);
    this.parentKey.set(key, key);
    this.rank.set(key, 0);
    this.setSize.set(key, 1);
  }

  find(element: T): T | undefined {
    const key = this.lookupByHash(this.hashFn(element), element);
    if (key === undefined) return undefined;
    return this.elementMap.get(findRootWithCompression(this.parentKey, key));
  }

  union(element1: T, element2: T): boolean {
    const k1 = this.lookupByHash(this.hashFn(element1), element1);
    const k2 = this.lookupByHash(this.hashFn(element2), element2);
    if (k1 === undefined || k2 === undefined) return false;
    return unionRoots(
      this.parentKey,
      this.rank,
      this.setSize,
      findRootWithCompression(this.parentKey, k1),
      findRootWithCompression(this.parentKey, k2)
    );
  }

  connected(element1: T, element2: T): boolean {
    const k1 = this.lookupByHash(this.hashFn(element1), element1);
    const k2 = this.lookupByHash(this.hashFn(element2), element2);
    if (k1 === undefined || k2 === undefined) return false;
    return sameKey(
      findRootWithCompression(this.parentKey, k1),
      findRootWithCompression(this.parentKey, k2)
    );
  }

  getSetSize(element: T): number {
    const key = this.lookupByHash(this.hashFn(element), element);
    if (key === undefined) return 0;
    return this.setSize.get(findRootWithCompression(this.parentKey, key)) || 0;
  }

  getSets(): Map<T, T[]> {
    const grouped = new Map<InternalKey, T[]>();
    for (const [elKey, element] of this.elementMap.entries()) {
      const rootKey = findRootWithCompression(this.parentKey, elKey);
      let group = grouped.get(rootKey);
      if (!group) {
        group = [];
        grouped.set(rootKey, group);
      }
      group.push(element);
    }
    const sets = new Map<T, T[]>();
    for (const [rootKey, group] of grouped.entries()) {
      sets.set(this.elementMap.get(rootKey)!, group);
    }
    return sets;
  }

  getSet(element: T): T[] {
    const key = this.lookupByHash(this.hashFn(element), element);
    if (key === undefined) return [];
    const rootKey = findRootWithCompression(this.parentKey, key);
    const result: T[] = [];
    for (const [elKey, el] of this.elementMap.entries()) {
      if (sameKey(findRootWithCompression(this.parentKey, elKey), rootKey)) result.push(el);
    }
    return result;
  }

  has(element: T): boolean {
    return this.lookupByHash(this.hashFn(element), element) !== undefined;
  }

  remove(element: T): boolean {
    const hash = this.hashFn(element);
    const key = this.lookupByHash(hash, element);
    if (key === undefined) return false;

    const rootKey = findRootWithCompression(this.parentKey, key);
    if (this.buckets) removeKeyFromBucket(this.buckets, hash, key as symbol);

    if (sameKey(key, rootKey)) {
      removeRootKey(this.parentKey, this.rank, this.setSize, this.elementMap, rootKey);
    } else {
      reparentChildren(this.parentKey, key, rootKey);
      const currentSize = this.setSize.get(rootKey);
      if (currentSize && currentSize > 0) this.setSize.set(rootKey, currentSize - 1);
    }
    this.elementMap.delete(key);
    this.parentKey.delete(key);
    this.rank.delete(key);
    return true;
  }

  clear(): void {
    this.elementMap.clear();
    this.parentKey.clear();
    this.rank.clear();
    this.setSize.clear();
    this.buckets?.clear();
  }

  elements(): T[] {
    return Array.from(this.elementMap.values());
  }

  getStats(): DisjointSetStats {
    const totalElements = this.parentKey.size;
    const numSets = this.setSize.size;
    let largestSetSize = 0;
    for (const size of this.setSize.values()) {
      if (size > largestSetSize) largestSetSize = size;
    }
    return {
      totalElements,
      numSets,
      largestSetSize,
      averageSetSize: numSets > 0 ? totalElements / numSets : 0,
      memoryBytes: totalElements * 32 * 3,
    };
  }

  get size(): number { return this.elementMap.size; }
  get numSets(): number { return this.setSize.size; }
  get isEmpty(): boolean { return this.parentKey.size === 0; }
}
