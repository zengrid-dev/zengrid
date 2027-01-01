import type { NodeId, TopologicalSortResult } from './dependency-graph.interface';

export { computeMaxDepthIterative } from './dependency-graph-depth';

type AdjMap = Map<NodeId, Set<NodeId>>;

/** Iterative reachability check (O(V + E), stack-safe). */
export function hasPathIterative(adj: AdjMap, start: NodeId, target: NodeId): boolean {
  const visited = new Set<NodeId>([start]);
  const stack: NodeId[] = [start];

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === target) return true;
    const neighbors = adj.get(node);
    if (!neighbors) continue;
    for (const next of neighbors) {
      if (next === target) return true;
      if (!visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return false;
}

/** Iterative transitive traversal with deduplication (excludes start). */
export function collectTransitiveIterative(adj: AdjMap, start: NodeId): NodeId[] {
  const visited = new Set<NodeId>([start]);
  const result: NodeId[] = [];
  const stack: NodeId[] = [start];

  while (stack.length > 0) {
    const node = stack.pop()!;
    const neighbors = adj.get(node);
    if (!neighbors) continue;
    for (const next of neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        result.push(next);
        stack.push(next);
      }
    }
  }
  return result;
}

/**
 * Multi-source iterative transitive closure sharing one visited set.
 * Runs in strict O(V_sub + E_sub) even for heavily overlapping `starts`.
 */
export function collectMultiSourceTransitive(adj: AdjMap, starts: Iterable<NodeId>): Set<NodeId> {
  const visited = new Set<NodeId>();
  const stack: NodeId[] = [];

  for (const start of starts) {
    if (!visited.has(start)) {
      visited.add(start);
      stack.push(start);
    }
  }

  while (stack.length > 0) {
    const node = stack.pop()!;
    const neighbors = adj.get(node);
    if (!neighbors) continue;
    for (const next of neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return visited;
}

/** Iterative 3-color DFS cycle detection walking `adj` (true dependency direction). */
export function detectCyclesIterative(adj: AdjMap): NodeId[][] {
  const cycles: NodeId[][] = [];
  const state = new Map<NodeId, number>();
  const path: NodeId[] = [];
  const pathIndex = new Map<NodeId, number>();

  for (const root of adj.keys()) {
    if (state.get(root) !== undefined) continue;
    const stack: Array<{ node: NodeId; iter: Iterator<NodeId> }> = [
      { node: root, iter: (adj.get(root) ?? new Set<NodeId>()).values() },
    ];
    state.set(root, 1);
    pathIndex.set(root, path.length);
    path.push(root);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const next = frame.iter.next();
      if (next.done) {
        state.set(frame.node, 2);
        pathIndex.delete(frame.node);
        path.pop();
        stack.pop();
        continue;
      }

      const neighbor = next.value;
      const ns = state.get(neighbor);
      if (ns === undefined) {
        state.set(neighbor, 1);
        pathIndex.set(neighbor, path.length);
        path.push(neighbor);
        stack.push({ node: neighbor, iter: (adj.get(neighbor) ?? new Set<NodeId>()).values() });
      } else if (ns === 1) {
        cycles.push([...path.slice(pathIndex.get(neighbor)!), neighbor]);
      }
    }
  }
  return cycles;
}

/**
 * Kahn's algorithm with head-pointer queue: strict O(V_sub + E_sub).
 * When `allowed` is provided, computes induced in-degrees from `dependents`
 * so unaffected dependency edges are never scanned.
 */
export function kahnTopologicalSort(
  nodes: Iterable<NodeId>,
  dependencies: AdjMap,
  dependents: AdjMap,
  allowed?: Set<NodeId>
): TopologicalSortResult {
  const inDegree = new Map<NodeId, number>();
  const queue: NodeId[] = [];
  const order: NodeId[] = [];

  if (allowed) {
    for (const node of nodes) {
      inDegree.set(node, 0);
    }
    for (const node of nodes) {
      const depts = dependents.get(node);
      if (!depts) continue;
      for (const dept of depts) {
        if (allowed.has(dept)) {
          inDegree.set(dept, inDegree.get(dept)! + 1);
        }
      }
    }
    for (const [node, degree] of inDegree.entries()) {
      if (degree === 0) queue.push(node);
    }
  } else {
    for (const node of nodes) {
      const degree = dependencies.get(node)?.size ?? 0;
      inDegree.set(node, degree);
      if (degree === 0) queue.push(node);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const node = queue[head++];
    order.push(node);
    const depts = dependents.get(node);
    if (!depts) continue;
    for (const dept of depts) {
      if (allowed && !allowed.has(dept)) continue;
      const nextDegree = inDegree.get(dept)! - 1;
      inDegree.set(dept, nextDegree);
      if (nextDegree === 0) queue.push(dept);
    }
  }

  const cycleNodes: NodeId[] = [];
  if (order.length !== inDegree.size) {
    for (const [node, degree] of inDegree.entries()) {
      if (degree > 0) cycleNodes.push(node);
    }
  }

  return { order, hasCycle: cycleNodes.length > 0, cycleNodes };
}
