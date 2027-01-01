import type { AdjacencyList, BFSOptions, PathResult } from './graph.interface';

/**
 * Breadth-First Search with head-pointer queue: true O(V + E) time, O(V) space.
 */
export function bfs<T>(graph: AdjacencyList<T>, start: T, options: BFSOptions<T> = {}): T[] {
  const visited = new Set<T>([start]);
  const queue: Array<{ node: T; level: number }> = [{ node: start, level: 0 }];
  const result: T[] = [];
  const maxDepth = options.maxDepth ?? Infinity;

  let head = 0;
  while (head < queue.length) {
    const { node, level } = queue[head++];
    result.push(node);
    options.onVisit?.(node, level);

    if (level >= maxDepth) continue;

    const neighbors = graph.get(node);
    if (!neighbors) continue;
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({ node: neighbor, level: level + 1 });
      }
    }
  }

  return result;
}

/** Unweighted shortest path via O(V + E) BFS (push + reverse path reconstruction). */
export function bfsShortestPath<T>(graph: AdjacencyList<T>, start: T, end: T): PathResult<T> {
  const visited = new Set<T>([start]);
  const parent = new Map<T, T | null>([[start, null]]);
  const queue: T[] = [start];

  let head = 0;
  while (head < queue.length) {
    const node = queue[head++];
    if (node === end) {
      const path: T[] = [];
      let current: T | null = end;
      while (current !== null) {
        path.push(current);
        current = parent.get(current) ?? null;
      }
      path.reverse();
      return { path, cost: path.length - 1, found: true };
    }

    const neighbors = graph.get(node);
    if (!neighbors) continue;
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        parent.set(neighbor, node);
        queue.push(neighbor);
      }
    }
  }

  return { path: [], cost: Infinity, found: false };
}

/** Find all nodes at exact unweighted distance from start in O(V + E). */
export function nodesAtDistance<T>(graph: AdjacencyList<T>, start: T, distance: number): T[] {
  if (distance < 0) return [];
  const visited = new Set<T>([start]);
  const queue: Array<{ node: T; dist: number }> = [{ node: start, dist: 0 }];
  const result: T[] = [];

  let head = 0;
  while (head < queue.length) {
    const { node, dist } = queue[head++];
    if (dist === distance) {
      result.push(node);
      continue;
    }
    if (dist > distance) break;

    const neighbors = graph.get(node);
    if (!neighbors) continue;
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({ node: neighbor, dist: dist + 1 });
      }
    }
  }

  return result;
}

export function connectedComponent<T>(graph: AdjacencyList<T>, start: T): T[] {
  return bfs(graph, start);
}

export function allConnectedComponents<T>(graph: AdjacencyList<T>): T[][] {
  const visited = new Set<T>();
  const components: T[][] = [];
  for (const node of graph.keys()) {
    if (!visited.has(node)) {
      const component = bfs(graph, node);
      for (let i = 0; i < component.length; i++) visited.add(component[i]);
      components.push(component);
    }
  }
  return components;
}
