import type { Rectangle, RTreeData, RTreeSearchResult } from './rtree.interface';
import {
  type RTreeNode,
  isRTreeNode,
  getChildBox,
  MinHeap,
  rectangleDistanceTo,
  rectsIntersect,
} from './rtree-algorithms';

export function searchNode<T>(
  rect: Rectangle,
  node: RTreeNode<T>,
  results: RTreeSearchResult<T>[]
): void {
  if (!rectsIntersect(rect, node.bbox)) return;
  if (node.leaf) {
    for (const item of node.children as RTreeData<T>[]) {
      if (rectsIntersect(rect, item.rect)) results.push({ rect: item.rect, data: item.data });
    }
  } else {
    for (const child of node.children as RTreeNode<T>[]) {
      searchNode(rect, child, results);
    }
  }
}

export function findNearest<T>(
  root: RTreeNode<T>,
  x: number,
  y: number,
  maxResults: number,
  maxDistance: number
): RTreeSearchResult<T>[] {
  const heap = new MinHeap<{ node: RTreeNode<T> | RTreeData<T>; dist: number; isItem: boolean }>(
    (entry) => entry.dist
  );
  const results: RTreeSearchResult<T>[] = [];

  heap.push({ node: root, dist: rectangleDistanceTo(root.bbox, x, y), isItem: false });

  while (heap.size > 0) {
    const current = heap.pop()!;
    if (current.dist > maxDistance) break;

    if (current.isItem) {
      const item = current.node as RTreeData<T>;
      results.push({ rect: item.rect, data: item.data, distance: current.dist });
      if (results.length === maxResults) break;
    } else {
      const node = current.node as RTreeNode<T>;
      for (const child of node.children) {
        const isLeafItem = !isRTreeNode(child);
        const dist = rectangleDistanceTo(getChildBox(child), x, y);
        if (dist <= maxDistance) {
          heap.push({ node: child, dist, isItem: isLeafItem });
        }
      }
    }
  }

  return results;
}

export function findItemPath<T>(
  rect: Rectangle,
  data: T | undefined,
  node: RTreeNode<T>,
  path: RTreeNode<T>[],
  result: RTreeData<T>[]
): void {
  if (result.length > 0) return;
  if (node.leaf) {
    for (const item of node.children as RTreeData<T>[]) {
      if (
        item.rect.minX === rect.minX &&
        item.rect.minY === rect.minY &&
        item.rect.maxX === rect.maxX &&
        item.rect.maxY === rect.maxY &&
        (data === undefined || item.data === data)
      ) {
        result.push(item);
        path.push(node);
        return;
      }
    }
  } else {
    for (const child of node.children as RTreeNode<T>[]) {
      if (rectsIntersect(child.bbox, rect)) {
        path.push(node);
        findItemPath(rect, data, child, path, result);
        if (result.length > 0) return;
        path.pop();
      }
    }
  }
}

export function collectAllItems<T>(node: RTreeNode<T>, results: RTreeSearchResult<T>[]): void {
  if (node.leaf) {
    for (const item of node.children as RTreeData<T>[]) {
      results.push({ rect: item.rect, data: item.data });
    }
  } else {
    for (const child of node.children as RTreeNode<T>[]) {
      collectAllItems(child, results);
    }
  }
}
