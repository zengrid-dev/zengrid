import type { Rectangle, RTreeData } from './rtree.interface';

export interface RTreeNode<T> {
  children: Array<RTreeNode<T> | RTreeData<T>>;
  bbox: Rectangle;
  height: number;
  leaf: boolean;
}

export function isRTreeNode<T>(obj: RTreeNode<T> | RTreeData<T>): obj is RTreeNode<T> {
  return 'children' in obj && 'height' in obj;
}

export function getChildBox<T>(child: RTreeNode<T> | RTreeData<T>): Rectangle {
  return isRTreeNode(child) ? child.bbox : child.rect;
}

export function rectArea(r: Rectangle): number {
  return Math.max(0, r.maxX - r.minX) * Math.max(0, r.maxY - r.minY);
}

export function mergedArea(a: Rectangle, b: Rectangle): number {
  return (Math.max(a.maxX, b.maxX) - Math.min(a.minX, b.minX)) *
         (Math.max(a.maxY, b.maxY) - Math.min(a.minY, b.minY));
}

export function calcNodeBBox<T>(node: RTreeNode<T>): void {
  if (node.children.length === 0) {
    node.bbox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    return;
  }
  const first = getChildBox(node.children[0]);
  let minX = first.minX;
  let minY = first.minY;
  let maxX = first.maxX;
  let maxY = first.maxY;
  for (let i = 1; i < node.children.length; i++) {
    const b = getChildBox(node.children[i]);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  node.bbox = { minX, minY, maxX, maxY };
}

/**
 * Guttman Quadratic Split: maximizes wasted area for seed pair, then assigns
 * remaining entries by highest enlargement preference gap while respecting minEntries.
 */
export function quadraticSplit<T>(
  children: Array<RTreeNode<T> | RTreeData<T>>,
  minEntries: number
): [Array<RTreeNode<T> | RTreeData<T>>, Array<RTreeNode<T> | RTreeData<T>>] {
  const n = children.length;
  let seedA = 0;
  let seedB = 1;
  let worstWaste = -Infinity;

  for (let i = 0; i < n; i++) {
    const bi = getChildBox(children[i]);
    const ai = rectArea(bi);
    for (let j = i + 1; j < n; j++) {
      const bj = getChildBox(children[j]);
      const waste = mergedArea(bi, bj) - ai - rectArea(bj);
      if (waste > worstWaste) {
        worstWaste = waste;
        seedA = i;
        seedB = j;
      }
    }
  }

  const groupA: Array<RTreeNode<T> | RTreeData<T>> = [children[seedA]];
  const groupB: Array<RTreeNode<T> | RTreeData<T>> = [children[seedB]];
  const boxA: Rectangle = { ...getChildBox(children[seedA]) };
  const boxB: Rectangle = { ...getChildBox(children[seedB]) };

  const remaining: Array<RTreeNode<T> | RTreeData<T>> = [];
  for (let i = 0; i < n; i++) {
    if (i !== seedA && i !== seedB) remaining.push(children[i]);
  }

  const extend = (dst: Rectangle, b: Rectangle) => {
    if (b.minX < dst.minX) dst.minX = b.minX;
    if (b.minY < dst.minY) dst.minY = b.minY;
    if (b.maxX > dst.maxX) dst.maxX = b.maxX;
    if (b.maxY > dst.maxY) dst.maxY = b.maxY;
  };

  while (remaining.length > 0) {
    if (groupA.length + remaining.length === minEntries) {
      groupA.push(...remaining);
      break;
    }
    if (groupB.length + remaining.length === minEntries) {
      groupB.push(...remaining);
      break;
    }

    let pickIdx = 0;
    let maxDiff = -1;
    let pickA = true;
    const areaA = rectArea(boxA);
    const areaB = rectArea(boxB);

    for (let i = 0; i < remaining.length; i++) {
      const b = getChildBox(remaining[i]);
      const dA = mergedArea(boxA, b) - areaA;
      const dB = mergedArea(boxB, b) - areaB;
      const diff = Math.abs(dA - dB);
      if (diff > maxDiff) {
        maxDiff = diff;
        pickIdx = i;
        pickA = dA < dB || (dA === dB && areaA <= areaB);
      }
    }

    const entry = remaining.splice(pickIdx, 1)[0];
    if (pickA) {
      groupA.push(entry);
      extend(boxA, getChildBox(entry));
    } else {
      groupB.push(entry);
      extend(boxB, getChildBox(entry));
    }
  }

  return [groupA, groupB];
}

export { MinHeap } from '../../collections/min-heap';

export function rectangleDistanceTo(rect: Rectangle, x: number, y: number): number {
  const dx = Math.max(rect.minX - x, 0, x - rect.maxX);
  const dy = Math.max(rect.minY - y, 0, y - rect.maxY);
  const d2 = dx * dx + dy * dy;
  return Number.isFinite(d2) ? Math.sqrt(d2) : Math.hypot(dx, dy);
}

export function rectsIntersect(a: Rectangle, b: Rectangle): boolean {
  return b.minX <= a.maxX && b.minY <= a.maxY && b.maxX >= a.minX && b.maxY >= a.minY;
}

export function enlargementNeeded(a: Rectangle, b: Rectangle): number {
  const diff = mergedArea(a, b) - rectArea(a);
  return Number.isNaN(diff) ? 0 : diff;
}
