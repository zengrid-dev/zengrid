import type {
  IRTree,
  Rectangle,
  RTreeData,
  RTreeOptions,
  RTreeSearchResult,
  RTreeStats,
} from './rtree.interface';
import {
  type RTreeNode,
  rectArea,
  calcNodeBBox,
  quadraticSplit,
  enlargementNeeded,
} from './rtree-algorithms';
import { bulkLoadSTR } from './rtree-bulk-load';
import {
  validateRTreeOptions,
  assertFiniteRect,
  assertOrderedRect,
  assertFinitePoint,
} from './rtree-validation';
import { searchNode, findNearest, findItemPath, collectAllItems } from './rtree-query';

/**
 * R-Tree spatial index with Guttman Quadratic Split, STR bulk load (rebuild),
 * validated bounds/configuration, and binary min-heap O(log n) nearest-neighbor search.
 */
export class RTree<T = any> implements IRTree<T> {
  private root: RTreeNode<T>;
  private options: Required<RTreeOptions>;
  private itemCount = 0;

  constructor(options: RTreeOptions = {}) {
    this.options = validateRTreeOptions(options);
    this.root = this.createNode([], 1, true);
  }

  insert(rect: Rectangle, data: T): void {
    assertFiniteRect(rect, 'insert');
    this.insertItem({ rect: { ...rect }, data });
    this.itemCount++;
  }

  search(rect: Rectangle): RTreeSearchResult<T>[] {
    assertOrderedRect(rect, 'search');
    const results: RTreeSearchResult<T>[] = [];
    if (this.itemCount > 0) searchNode(rect, this.root, results);
    return results;
  }

  searchAtPoint(x: number, y: number): RTreeSearchResult<T>[] {
    assertFinitePoint(x, y, 'searchAtPoint');
    return this.search({ minX: x, minY: y, maxX: x, maxY: y });
  }

  nearest(x: number, y: number, maxResults = 1, maxDistance = Infinity): RTreeSearchResult<T>[] {
    assertFinitePoint(x, y, 'nearest');
    if (Number.isNaN(maxDistance)) {
      throw new RangeError('RTree nearest maxDistance must not be NaN');
    }
    if (this.itemCount === 0 || maxResults <= 0 || maxDistance < 0) return [];
    return findNearest(this.root, x, y, maxResults, maxDistance);
  }

  remove(rect: Rectangle, data?: T): boolean {
    assertOrderedRect(rect, 'remove');
    const path: RTreeNode<T>[] = [];
    const toRemove: RTreeData<T>[] = [];
    findItemPath(rect, data, this.root, path, toRemove);
    if (toRemove.length === 0) return false;

    const leaf = path[path.length - 1];
    const index = leaf.children.indexOf(toRemove[0]);
    if (index === -1) return false;

    leaf.children.splice(index, 1);
    this.itemCount--;

    for (let i = path.length - 1; i >= 0; i--) {
      if (path[i].children.length === 0) {
        if (i > 0) {
          const parent = path[i - 1];
          parent.children.splice(parent.children.indexOf(path[i]), 1);
        } else {
          this.root = this.createNode([], 1, true);
        }
      } else {
        calcNodeBBox(path[i]);
      }
    }
    return true;
  }

  clear(): void {
    this.root = this.createNode([], 1, true);
    this.itemCount = 0;
  }

  all(): RTreeSearchResult<T>[] {
    const results: RTreeSearchResult<T>[] = [];
    if (this.itemCount > 0) collectAllItems(this.root, results);
    return results;
  }

  isEmpty(): boolean {
    return this.itemCount === 0;
  }

  getStats(): RTreeStats {
    let nodeCount = 0;
    const countNodes = (node: RTreeNode<T>): void => {
      nodeCount++;
      if (!node.leaf) {
        for (const child of node.children) countNodes(child as RTreeNode<T>);
      }
    };
    if (this.itemCount > 0) countNodes(this.root);
    return {
      size: this.itemCount,
      height: this.root.height,
      nodeCount,
      bounds: this.itemCount > 0 ? { ...this.root.bbox } : null,
    };
  }

  /** Bulk-load rebuild using Sort-Tile-Recursive (STR) packing for tight MBRs. */
  rebuild(): void {
    if (this.itemCount === 0) return;
    const items = this.all().map((r) => ({ rect: r.rect, data: r.data }));
    this.root = bulkLoadSTR(items, this.options.maxEntries);
  }

  private createNode(
    children: Array<RTreeNode<T> | RTreeData<T>>,
    height: number,
    leaf: boolean
  ): RTreeNode<T> {
    const node: RTreeNode<T> = {
      children,
      bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      height,
      leaf,
    };
    if (children.length > 0) calcNodeBBox(node);
    return node;
  }

  private insertItem(item: RTreeData<T>): void {
    const bbox = item.rect;
    const insertPath: RTreeNode<T>[] = [this.root];
    let node = this.root;

    while (!node.leaf && node.children.length > 0) {
      let best = node.children[0] as RTreeNode<T>;
      let minEnlarge = enlargementNeeded(best.bbox, bbox);
      for (let i = 1; i < node.children.length; i++) {
        const child = node.children[i] as RTreeNode<T>;
        const enlarge = enlargementNeeded(child.bbox, bbox);
        if (
          enlarge < minEnlarge ||
          (enlarge === minEnlarge && rectArea(child.bbox) < rectArea(best.bbox))
        ) {
          minEnlarge = enlarge;
          best = child;
        }
      }
      node = best;
      insertPath.push(node);
    }

    node.children.push(item);
    calcNodeBBox(node);

    for (let level = insertPath.length - 1; level >= 0; level--) {
      const current = insertPath[level];
      const parent = level > 0 ? insertPath[level - 1] : undefined;
      if (current.children.length > this.options.maxEntries) {
        const [left, right] = quadraticSplit(current.children, this.options.minEntries);
        if (parent) {
          current.children = left;
          calcNodeBBox(current);
          parent.children.push(this.createNode(right, current.height, current.leaf));
          calcNodeBBox(parent);
        } else {
          const leftNode = this.createNode(left, current.height, current.leaf);
          const rightNode = this.createNode(right, current.height, current.leaf);
          this.root = this.createNode([leftNode, rightNode], current.height + 1, false);
        }
      } else if (parent) {
        calcNodeBBox(parent);
      }
    }
  }
}
