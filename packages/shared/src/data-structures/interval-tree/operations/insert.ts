/**
 * Insert Operations
 * Handles insertion of intervals into the tree with strict (interval, id) tie-breaking.
 */

import type { Interval, IntervalData } from '../interval-tree.interface';
import { IntervalNode, updateMax, updateHeight } from '../node';
import { balance } from './balance';

/** Strict total order over IntervalData so duplicates stay ordered across AVL rotations. */
export function compareWithId<T>(
  a: IntervalData<T>,
  b: IntervalData<T>,
  comparator: (a: Interval, b: Interval) => number
): number {
  const cmp = comparator(a, b);
  if (cmp !== 0) return cmp;
  const idA = a.id ?? 0;
  const idB = b.id ?? 0;
  if (idA === idB) return 0;
  if (typeof idA === 'number' && typeof idB === 'number') return idA < idB ? -1 : 1;
  return String(idA) < String(idB) ? -1 : 1;
}

export function insertNode<T>(
  node: IntervalNode<T> | null,
  interval: IntervalData<T>,
  comparator: (a: Interval, b: Interval) => number,
  allowDuplicates: boolean,
  balanced: boolean,
  onInsert?: () => void
): IntervalNode<T> {
  if (node === null) {
    onInsert?.();
    return new IntervalNode(interval);
  }

  const baseCmp = comparator(interval, node.interval);
  if (baseCmp === 0 && !allowDuplicates) {
    return node;
  }

  const cmp = baseCmp !== 0 ? baseCmp : compareWithId(interval, node.interval, comparator);

  if (cmp < 0) {
    node.left = insertNode(node.left, interval, comparator, allowDuplicates, balanced, onInsert);
  } else {
    node.right = insertNode(node.right, interval, comparator, allowDuplicates, balanced, onInsert);
  }

  updateMax(node);

  if (balanced) {
    updateHeight(node);
    return balance(node);
  }

  return node;
}
