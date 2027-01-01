import { DependencyGraph as SharedDependencyGraph, type NodeId } from '@zengrid/shared';

/**
 * Compatibility facade over `@zengrid/shared`'s canonical `DependencyGraph`.
 * Preserves the historical generic `<T = string>` API, `getNodes()`, `hasCycle()`,
 * `topologicalSort(): T[] | null`, and `size()` without duplicating graph algorithms.
 */
export class DependencyGraph<T = string> {
  private readonly inner = new SharedDependencyGraph({
    allowSelfLoops: false,
    throwOnCycle: false,
  });
  private readonly idToNode = new Map<string, T>();
  private readonly nodeToId = new Map<T, string>();
  private nextId = 0;

  private keyFor(node: T): string {
    const existing = this.nodeToId.get(node);
    if (existing !== undefined) return existing;
    const key = typeof node === 'string' ? `s:${node}` : `o:${this.nextId++}`;
    this.nodeToId.set(node, key);
    this.idToNode.set(key, node);
    return key;
  }

  private lookupKey(node: T): string | undefined {
    return this.nodeToId.get(node);
  }

  private toNodes(keys: NodeId[]): T[] {
    const result: T[] = [];
    for (const key of keys) {
      const k = String(key);
      if (this.idToNode.has(k)) {
        result.push(this.idToNode.get(k)!);
      }
    }
    return result;
  }

  addNode(node: T): void {
    this.inner.addNode(this.keyFor(node));
  }

  addDependency(from: T, to: T): void {
    this.inner.addDependency(this.keyFor(from), this.keyFor(to));
  }

  removeDependency(from: T, to: T): void {
    const fromKey = this.lookupKey(from);
    const toKey = this.lookupKey(to);
    if (fromKey !== undefined && toKey !== undefined) {
      this.inner.removeDependency(fromKey, toKey);
    }
  }

  removeNode(node: T): void {
    const key = this.lookupKey(node);
    if (key === undefined) return;
    this.inner.removeNode(key);
    this.nodeToId.delete(node);
    this.idToNode.delete(key);
  }

  getDependencies(node: T): T[] {
    const key = this.lookupKey(node);
    return key === undefined ? [] : this.toNodes(this.inner.getDependencies(key));
  }

  getDependents(node: T): T[] {
    const key = this.lookupKey(node);
    return key === undefined ? [] : this.toNodes(this.inner.getDependents(key));
  }

  wouldCreateCycle(from: T, to: T): boolean {
    const fromKey = this.lookupKey(from);
    const toKey = this.lookupKey(to);
    if (from === to) return true;
    if (fromKey === undefined || toKey === undefined) return false;
    return this.inner.wouldCreateCycle(fromKey, toKey);
  }

  hasCycle(): boolean {
    return this.inner.detectCycles().length > 0;
  }

  topologicalSort(): T[] | null {
    const result = this.inner.topologicalSort();
    if (result.hasCycle) return null;
    return this.toNodes(result.order);
  }

  getNodes(): T[] {
    return this.toNodes(this.inner.getAllNodes());
  }

  hasNode(node: T): boolean {
    const key = this.lookupKey(node);
    return key !== undefined && this.inner.hasNode(key);
  }

  clear(): void {
    this.inner.clear();
    this.idToNode.clear();
    this.nodeToId.clear();
    this.nextId = 0;
  }

  size(): number {
    return this.inner.getStats().nodeCount;
  }
}
