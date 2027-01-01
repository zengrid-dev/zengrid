import { canonicalKey } from '../../keys/canonical-key-encoder';

export type HashKey = string | number;
export type InternalKey = HashKey | symbol;

/**
 * Keep numbers in Map's numeric keyspace (never collides with canonicalKey strings)
 * while normalizing -0 to +0. All non-numbers (including strings like 'B1;')
 * go through canonicalKey so raw strings cannot alias tagged encodings.
 */
export function defaultHashFn<T>(element: T): HashKey {
  if (typeof element === 'number') {
    return element === 0 ? 0 : element;
  }
  return canonicalKey(element);
}

/** SameValueZero comparison for internal/hash keys (handles NaN === NaN and -0 === +0). */
export function sameKey(a: InternalKey, b: InternalKey): boolean {
  return a === b || (a !== a && b !== b);
}

/** Custom equality check with SameValueZero NaN fallback so stored NaN stays retrievable/removable. */
export function matchesElement<T>(
  equalityFn: (a: T, b: T) => boolean,
  a: T,
  b: T
): boolean {
  return equalityFn(a, b) || (a !== a && b !== b);
}

export function findRootWithCompression(
  parentKey: Map<InternalKey, InternalKey>,
  startKey: InternalKey
): InternalKey {
  const pathKeys: InternalKey[] = [];
  let curKey = startKey;

  while (true) {
    const nextKey = parentKey.get(curKey)!;
    if (sameKey(curKey, nextKey)) {
      for (let i = 0; i < pathKeys.length; i++) {
        parentKey.set(pathKeys[i], curKey);
      }
      return curKey;
    }
    pathKeys.push(curKey);
    curKey = nextKey;
  }
}

export function reparentChildren(
  parentKey: Map<InternalKey, InternalKey>,
  removedKey: InternalKey,
  newParentKey: InternalKey
): void {
  for (const [elKey, pKey] of parentKey.entries()) {
    if (!sameKey(elKey, removedKey) && sameKey(pKey, removedKey)) {
      parentKey.set(elKey, newParentKey);
    }
  }
}

export function removeKeyFromBucket(
  buckets: Map<HashKey, symbol[]>,
  hash: HashKey,
  key: symbol
): void {
  const bucket = buckets.get(hash);
  if (!bucket) return;
  const idx = bucket.indexOf(key);
  if (idx === -1) return;
  if (bucket.length === 1) {
    buckets.delete(hash);
  } else {
    bucket[idx] = bucket[bucket.length - 1];
    bucket.pop();
  }
}

export function removeRootKey(
  parentKey: Map<InternalKey, InternalKey>,
  rank: Map<InternalKey, number>,
  setSize: Map<InternalKey, number>,
  elementMap: Map<InternalKey, unknown>,
  rootKey: InternalKey
): void {
  const remainingKeys: InternalKey[] = [];
  for (const elKey of elementMap.keys()) {
    if (!sameKey(elKey, rootKey) && sameKey(findRootWithCompression(parentKey, elKey), rootKey)) {
      remainingKeys.push(elKey);
    }
  }
  if (remainingKeys.length > 0) {
    const newRoot = remainingKeys[0];
    parentKey.set(newRoot, newRoot);
    rank.set(newRoot, remainingKeys.length > 1 ? 1 : 0);
    setSize.set(newRoot, remainingKeys.length);
    for (let i = 1; i < remainingKeys.length; i++) {
      parentKey.set(remainingKeys[i], newRoot);
    }
  }
  setSize.delete(rootKey);
}

export function resolveOrInsertBucketKey<T>(
  buckets: Map<HashKey, symbol[]>,
  elementMap: Map<InternalKey, T>,
  equalityFn: (a: T, b: T) => boolean,
  hash: HashKey,
  element: T
): symbol | undefined {
  let bucket = buckets.get(hash);
  if (bucket) {
    for (let i = 0; i < bucket.length; i++) {
      if (matchesElement(equalityFn, elementMap.get(bucket[i])!, element)) return undefined;
    }
  } else {
    bucket = [];
    buckets.set(hash, bucket);
  }
  const key = Symbol();
  bucket.push(key);
  return key;
}

export function unionRoots(
  parentKey: Map<InternalKey, InternalKey>,
  rank: Map<InternalKey, number>,
  setSize: Map<InternalKey, number>,
  root1: InternalKey,
  root2: InternalKey
): boolean {
  if (sameKey(root1, root2)) return false;
  const rank1 = rank.get(root1)!;
  const rank2 = rank.get(root2)!;
  const size1 = setSize.get(root1)!;
  const size2 = setSize.get(root2)!;

  if (rank1 < rank2) {
    parentKey.set(root1, root2);
    setSize.set(root2, size1 + size2);
    setSize.delete(root1);
  } else if (rank1 > rank2) {
    parentKey.set(root2, root1);
    setSize.set(root1, size1 + size2);
    setSize.delete(root2);
  } else {
    parentKey.set(root2, root1);
    rank.set(root1, rank1 + 1);
    setSize.set(root1, size1 + size2);
    setSize.delete(root2);
  }
  return true;
}
