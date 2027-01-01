import type { AggregateFunction, AggregationType } from './segment-tree.interface';
import { SegmentTreeUtils } from './segment-tree.interface';
import { applyUpdate, type RangeApplyFn } from './lazy-propagation';

/**
 * Pure (non-mutating) structural validator that stays exact with pending lazy tags.
 */
export function validateNode<T>(
  tree: T[],
  lazy: T[],
  hasLazy: Uint8Array,
  aggregate: AggregateFunction<T>,
  type: AggregationType,
  n: number,
  node: number,
  start: number,
  end: number,
  customApply?: RangeApplyFn<T>,
  pendingTag?: { value: T }
): boolean {
  if (n === 0) return true;

  const effective = (idx: number, s: number, e: number, carried?: { value: T }): T => {
    let tag = carried;
    if (hasLazy[idx] === 1) {
      tag = { value: tag ? aggregate(tag.value, lazy[idx]) : lazy[idx] };
    }
    return tag ? applyUpdate(tree[idx], tag.value, e - s + 1, aggregate, type, customApply) : tree[idx];
  };

  if (start === end) {
    return true;
  }

  let childTag = pendingTag;
  if (hasLazy[node] === 1) {
    childTag = { value: childTag ? aggregate(childTag.value, lazy[node]) : lazy[node] };
  }

  const mid = SegmentTreeUtils.mid(start, end);
  const leftChild = SegmentTreeUtils.leftChild(node);
  const rightChild = SegmentTreeUtils.rightChild(node);

  const nodeVal = effective(node, start, end, pendingTag);
  const leftVal = effective(leftChild, start, mid, childTag);
  const rightVal = effective(rightChild, mid + 1, end, childTag);
  const expected = aggregate(leftVal, rightVal);

  if (!Object.is(nodeVal, expected) && nodeVal !== expected) {
    return false;
  }

  return (
    validateNode(tree, lazy, hasLazy, aggregate, type, n, leftChild, start, mid, customApply, childTag) &&
    validateNode(tree, lazy, hasLazy, aggregate, type, n, rightChild, mid + 1, end, customApply, childTag)
  );
}
