/**
 * Delete Operations
 * Handles deletion of intervals from the tree without double-decrementing size.
 */

import type { Interval, IntervalData } from '../interval-tree.interface';
import { IntervalNode, findMinNode, updateMax, updateHeight } from '../node';
import { balance } from './balance';
import { compareWithId } from './insert';

export function deleteNode<T>(
  node: IntervalNode<T> | null,
  interval: IntervalData<T>,
  comparator: (a: Interval, b: Interval) => number,
  balanced: boolean,
  onDelete?: () => void
): IntervalNode<T> | null {
  if (node === null) {
    return null;
  }

  if (node.interval.id === interval.id) {
    onDelete?.();

    // Case 1: Leaf node
    if (node.left === null && node.right === null) {
      return null;
    }

    // Case 2: One child
    if (node.left === null) return node.right;
    if (node.right === null) return node.left;

    // Case 3: Two children — replace with inorder successor; do NOT pass onDelete again.
    const successor = findMinNode(node.right);
    if (successor) {
      node.interval = successor.interval;
      node.right = deleteNode(node.right, successor.interval, comparator, balanced, undefined);
    }
  } else {
    const cmp = compareWithId(interval, node.interval, comparator);
    if (cmp < 0) {
      node.left = deleteNode(node.left, interval, comparator, balanced, onDelete);
    } else {
      node.right = deleteNode(node.right, interval, comparator, balanced, onDelete);
    }
  }

  updateMax(node);

  if (balanced) {
    updateHeight(node);
    return balance(node);
  }

  return node;
}

export function findById<T>(
  node: IntervalNode<T> | null,
  id: string | number
): IntervalData<T> | null {
  if (node === null) return null;
  if (node.interval.id === id) return node.interval;

  const left = findById(node.left, id);
  if (left) return left;
  return findById(node.right, id);
}
