import type { RTreeData } from './rtree.interface';
import { type RTreeNode, getChildBox, calcNodeBBox } from './rtree-algorithms';
import { validateMaxEntries } from './rtree-validation';

function compareCenterX<T>(
  a: RTreeNode<T> | RTreeData<T>,
  b: RTreeNode<T> | RTreeData<T>
): number {
  const ba = getChildBox(a);
  const bb = getChildBox(b);
  const ca = ba.minX * 0.5 + ba.maxX * 0.5;
  const cb = bb.minX * 0.5 + bb.maxX * 0.5;
  return ca < cb ? -1 : ca > cb ? 1 : 0;
}

function compareCenterY<T>(
  a: RTreeNode<T> | RTreeData<T>,
  b: RTreeNode<T> | RTreeData<T>
): number {
  const ba = getChildBox(a);
  const bb = getChildBox(b);
  const ca = ba.minY * 0.5 + ba.maxY * 0.5;
  const cb = bb.minY * 0.5 + bb.maxY * 0.5;
  return ca < cb ? -1 : ca > cb ? 1 : 0;
}

/** STR (Sort-Tile-Recursive) bulk loading for optimal R-Tree packing. */
export function bulkLoadSTR<T>(items: RTreeData<T>[], maxEntries: number): RTreeNode<T> {
  validateMaxEntries(maxEntries);
  const makeNode = (
    children: Array<RTreeNode<T> | RTreeData<T>>,
    height: number,
    leaf: boolean
  ): RTreeNode<T> => {
    const node: RTreeNode<T> = {
      children,
      bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      height,
      leaf,
    };
    calcNodeBBox(node);
    return node;
  };

  if (items.length <= maxEntries) return makeNode(items, 1, true);

  let level: Array<RTreeNode<T> | RTreeData<T>> = items;
  let height = 1;
  while (level.length > maxEntries) {
    const leaf = height === 1;
    const nodeCount = Math.ceil(level.length / maxEntries);
    const sliceCount = Math.ceil(Math.sqrt(nodeCount));
    const sliceSize = sliceCount * maxEntries;

    const sortedX = [...level].sort(compareCenterX);

    const nextLevel: RTreeNode<T>[] = [];
    for (let i = 0; i < sortedX.length; i += sliceSize) {
      const slice = sortedX.slice(i, i + sliceSize).sort(compareCenterY);
      for (let j = 0; j < slice.length; j += maxEntries) {
        nextLevel.push(makeNode(slice.slice(j, j + maxEntries), height, leaf));
      }
    }
    level = nextLevel;
    height++;
  }

  return makeNode(level, height, false);
}
