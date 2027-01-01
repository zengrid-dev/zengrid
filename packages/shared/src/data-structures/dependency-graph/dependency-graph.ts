import type {
  IDependencyGraph,
  NodeId,
  DependencyGraphOptions,
  TopologicalSortResult,
  GraphStats,
} from './dependency-graph.interface';
import {
  hasPathIterative,
  collectTransitiveIterative,
  collectMultiSourceTransitive,
  detectCyclesIterative,
  kahnTopologicalSort,
  computeMaxDepthIterative,
} from './dependency-graph-algos';

/**
 * Dependency Graph (Directed Acyclic Graph) for formula calculation order and cycles.
 * Edge convention: addDependency(from, to) means `from` depends on `to`.
 */
export class DependencyGraph implements IDependencyGraph {
  /** Map of node -> nodes it depends on */
  private dependencies: Map<NodeId, Set<NodeId>> = new Map();
  /** Map of node -> nodes that depend on it */
  private dependents: Map<NodeId, Set<NodeId>> = new Map();
  private options: Required<DependencyGraphOptions>;

  constructor(options: DependencyGraphOptions = {}) {
    this.options = {
      allowSelfLoops: options.allowSelfLoops ?? false,
      throwOnCycle: options.throwOnCycle ?? false,
    };
  }

  addNode(id: NodeId): void {
    if (!this.dependencies.has(id)) {
      this.dependencies.set(id, new Set());
      this.dependents.set(id, new Set());
    }
  }

  addDependency(from: NodeId, to: NodeId): boolean {
    if (!this.options.allowSelfLoops && from === to) {
      if (this.options.throwOnCycle) {
        throw new Error(`Self-loop detected: ${from} depends on itself`);
      }
      return false;
    }

    this.addNode(from);
    this.addNode(to);

    if (this.wouldCreateCycle(from, to)) {
      if (this.options.throwOnCycle) {
        throw new Error(`Circular dependency detected: adding ${from} → ${to} creates a cycle`);
      }
      return false;
    }

    this.dependencies.get(from)!.add(to);
    this.dependents.get(to)!.add(from);
    return true;
  }

  removeNode(id: NodeId): boolean {
    if (!this.hasNode(id)) return false;

    const deps = this.dependencies.get(id)!;
    for (const dep of deps) {
      this.dependents.get(dep)?.delete(id);
    }

    const depts = this.dependents.get(id)!;
    for (const dept of depts) {
      this.dependencies.get(dept)?.delete(id);
    }

    this.dependencies.delete(id);
    this.dependents.delete(id);
    return true;
  }

  removeDependency(from: NodeId, to: NodeId): boolean {
    if (!this.hasDependency(from, to)) return false;
    this.dependencies.get(from)!.delete(to);
    this.dependents.get(to)!.delete(from);
    return true;
  }

  hasNode(id: NodeId): boolean {
    return this.dependencies.has(id);
  }

  hasDependency(from: NodeId, to: NodeId): boolean {
    return this.dependencies.get(from)?.has(to) ?? false;
  }

  getDependencies(id: NodeId): NodeId[] {
    return Array.from(this.dependencies.get(id) ?? []);
  }

  getDependents(id: NodeId): NodeId[] {
    return Array.from(this.dependents.get(id) ?? []);
  }

  getTransitiveDependencies(id: NodeId): NodeId[] {
    return collectTransitiveIterative(this.dependencies, id);
  }

  getTransitiveDependents(id: NodeId): NodeId[] {
    return collectTransitiveIterative(this.dependents, id);
  }

  /**
   * Check if adding `from` depends on `to` creates a cycle.
   * A cycle exists iff `to` already transitively depends on `from` (walk `dependencies`).
   */
  wouldCreateCycle(from: NodeId, to: NodeId): boolean {
    if (from === to) return !this.options.allowSelfLoops;
    if (!this.hasNode(to) || !this.hasNode(from)) return false;
    return hasPathIterative(this.dependencies, to, from);
  }

  detectCycles(): NodeId[][] {
    return detectCyclesIterative(this.dependencies);
  }

  topologicalSort(): TopologicalSortResult {
    return kahnTopologicalSort(this.dependencies.keys(), this.dependencies, this.dependents);
  }

  /** Multi-source closure + Kahn's sort on the affected subgraph: O(V_sub + E_sub). */
  getCalculationOrder(changedNodes: NodeId[]): NodeId[] {
    const affected = collectMultiSourceTransitive(this.dependents, changedNodes);
    const { order, hasCycle } = kahnTopologicalSort(
      affected,
      this.dependencies,
      this.dependents,
      affected
    );
    if (hasCycle && this.options.throwOnCycle) {
      throw new Error('Cycle detected in calculation order');
    }
    return order;
  }

  clear(): void {
    this.dependencies.clear();
    this.dependents.clear();
  }

  getAllNodes(): NodeId[] {
    return Array.from(this.dependencies.keys());
  }

  getStats(): GraphStats {
    let edgeCount = 0;
    let sourceCount = 0;
    let sinkCount = 0;

    for (const [node, deps] of this.dependencies.entries()) {
      edgeCount += deps.size;
      if (deps.size === 0) sourceCount++;
      if (this.dependents.get(node)!.size === 0) sinkCount++;
    }

    return {
      nodeCount: this.dependencies.size,
      edgeCount,
      sourceCount,
      sinkCount,
      maxDepth: computeMaxDepthIterative(this.dependencies),
    };
  }

  clone(): IDependencyGraph {
    const cloned = new DependencyGraph(this.options);
    for (const node of this.dependencies.keys()) {
      cloned.addNode(node);
    }
    for (const [from, deps] of this.dependencies.entries()) {
      for (const to of deps) {
        cloned.addDependency(from, to);
      }
    }
    return cloned;
  }
}
