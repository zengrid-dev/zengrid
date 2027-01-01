import type { AggregateFunction } from './segment-tree.interface';
import { SegmentTreeUtils, AggregationType } from './segment-tree.interface';

export type RangeApplyFn<T> = (nodeValue: T, updateValue: T, rangeSize: number) => T;

export function pushDown<T>(
  tree: T[],
  lazy: T[],
  hasLazy: Uint8Array,
  aggregate: AggregateFunction<T>,
  identityValue: T,
  type: AggregationType,
  node: number,
  start: number,
  end: number,
  customApply?: RangeApplyFn<T>
): void {
  if (hasLazy[node] === 0) {
    return;
  }

  const tag = lazy[node];
  tree[node] = applyUpdate(tree[node], tag, end - start + 1, aggregate, type, customApply);

  if (start !== end) {
    const leftChild = SegmentTreeUtils.leftChild(node);
    const rightChild = SegmentTreeUtils.rightChild(node);

    if (hasLazy[leftChild] === 1) {
      lazy[leftChild] = aggregate(lazy[leftChild], tag);
    } else {
      lazy[leftChild] = tag;
      hasLazy[leftChild] = 1;
    }

    if (hasLazy[rightChild] === 1) {
      lazy[rightChild] = aggregate(lazy[rightChild], tag);
    } else {
      lazy[rightChild] = tag;
      hasLazy[rightChild] = 1;
    }
  }

  lazy[node] = identityValue;
  hasLazy[node] = 0;
}

export function applyUpdate<T>(
  nodeValue: T,
  updateValue: T,
  rangeSize: number,
  aggregate: AggregateFunction<T>,
  type: AggregationType,
  customApply?: RangeApplyFn<T>
): T {
  if (type === AggregationType.SUM) {
    const update = (updateValue as unknown as number) * rangeSize;
    return aggregate(nodeValue, update as unknown as T);
  }
  if (type === AggregationType.PRODUCT) {
    const factor = Math.pow(updateValue as unknown as number, rangeSize);
    return aggregate(nodeValue, factor as unknown as T);
  }
  if (type === AggregationType.CUSTOM && customApply) {
    return customApply(nodeValue, updateValue, rangeSize);
  }
  // MIN, MAX, GCD, LCM are idempotent associative ops: op(node, v) is exact for any rangeSize.
  return aggregate(nodeValue, updateValue);
}
