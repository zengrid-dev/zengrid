/**
 * Traversal & strict structural validation operations.
 */

import type { IntervalData } from '../interval-tree.interface';
import { IntervalNode, getHeight } from '../node';

export function inorder<T>(node: IntervalNode<T> | null, result: IntervalData<T>[]): void {
  if (node === null) return;
  inorder(node.left, result);
  result.push(node.interval);
  inorder(node.right, result);
}

export function forEach<T>(
  node: IntervalNode<T> | null,
  callback: (interval: IntervalData<T>) => void
): void {
  if (node === null) return;
  forEach(node.left, callback);
  callback(node.interval);
  forEach(node.right, callback);
}

/**
 * Validate global BST bounds, subtree max augmentation, node height, and AVL balance.
 */
export function validateNode<T>(
  node: IntervalNode<T> | null,
  comparator: (a: IntervalData<T>, b: IntervalData<T>) => number,
  balanced = false,
  minBound: IntervalData<T> | null = null,
  maxBound: IntervalData<T> | null = null
): boolean {
  if (node === null) return true;

  if (minBound !== null && comparator(node.interval, minBound) < 0) return false;
  if (maxBound !== null && comparator(node.interval, maxBound) > 0) return false;

  const expectedMax = Math.max(
    node.interval.end,
    node.left?.max ?? -Infinity,
    node.right?.max ?? -Infinity
  );
  if (node.max !== expectedMax) return false;

  if (balanced) {
    const leftH = getHeight(node.left);
    const rightH = getHeight(node.right);
    if (node.height !== 1 + Math.max(leftH, rightH)) return false;
    if (Math.abs(leftH - rightH) > 1) return false;
  }

  return (
    validateNode(node.left, comparator, balanced, minBound, node.interval) &&
    validateNode(node.right, comparator, balanced, node.interval, maxBound)
  );
}
