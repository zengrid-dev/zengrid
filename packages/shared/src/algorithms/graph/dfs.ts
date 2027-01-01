import type { AdjacencyList, DFSOptions } from './graph.interface';

/**
 * Iterative Depth-First Search: O(V + E), stack-safe for deep graphs.
 */
export function dfs<T>(graph: AdjacencyList<T>, start: T, options: DFSOptions<T> = {}): T[] {
  const visited = new Set<T>();
  const onStack = new Set<T>();
  const result: T[] = [];

  const stack: Array<{ node: T; depth: number; iter: Iterator<T> }> = [];
  visited.add(start);
  onStack.add(start);
  result.push(start);
  options.onVisit?.(start, 0);
  stack.push({ node: start, depth: 0, iter: (graph.get(start) ?? new Set<T>()).values() });

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    const next = frame.iter.next();
    if (next.done) {
      onStack.delete(frame.node);
      options.onBacktrack?.(frame.node);
      stack.pop();
      continue;
    }

    const neighbor = next.value;
    if (onStack.has(neighbor)) {
      options.onBackEdge?.(frame.node, neighbor);
    } else if (!visited.has(neighbor)) {
      visited.add(neighbor);
      onStack.add(neighbor);
      result.push(neighbor);
      options.onVisit?.(neighbor, frame.depth + 1);
      stack.push({
        node: neighbor,
        depth: frame.depth + 1,
        iter: (graph.get(neighbor) ?? new Set<T>()).values(),
      });
    }
  }

  return result;
}

/** Iterative DFS path finder: O(V + E). */
export function dfsPath<T>(graph: AdjacencyList<T>, start: T, end: T): T[] {
  const visited = new Set<T>([start]);
  const path: T[] = [start];
  if (start === end) return path;

  const stack: Array<{ node: T; iter: Iterator<T> }> = [
    { node: start, iter: (graph.get(start) ?? new Set<T>()).values() },
  ];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    const next = frame.iter.next();
    if (next.done) {
      path.pop();
      stack.pop();
      continue;
    }
    const neighbor = next.value;
    if (visited.has(neighbor)) continue;
    visited.add(neighbor);
    path.push(neighbor);
    if (neighbor === end) return path;
    stack.push({ node: neighbor, iter: (graph.get(neighbor) ?? new Set<T>()).values() });
  }

  return [];
}

/** Iterative cycle detection across all components: O(V + E). */
export function hasCycle<T>(graph: AdjacencyList<T>): boolean {
  const state = new Map<T, number>(); // 1 = visiting, 2 = done

  for (const root of graph.keys()) {
    if (state.get(root) !== undefined) continue;
    state.set(root, 1);
    const stack: Array<{ node: T; iter: Iterator<T> }> = [
      { node: root, iter: (graph.get(root) ?? new Set<T>()).values() },
    ];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const next = frame.iter.next();
      if (next.done) {
        state.set(frame.node, 2);
        stack.pop();
        continue;
      }
      const neighbor = next.value;
      const s = state.get(neighbor);
      if (s === 1) return true;
      if (s === undefined) {
        state.set(neighbor, 1);
        stack.push({ node: neighbor, iter: (graph.get(neighbor) ?? new Set<T>()).values() });
      }
    }
  }

  return false;
}

/**
 * Iterative Tarjan's Strongly Connected Components: O(V + E), zero recursion limit.
 */
export function stronglyConnectedComponents<T>(graph: AdjacencyList<T>): T[][] {
  const index = new Map<T, number>();
  const lowLink = new Map<T, number>();
  const onStack = new Set<T>();
  const tarjanStack: T[] = [];
  const components: T[][] = [];
  let currentIndex = 0;

  for (const root of graph.keys()) {
    if (index.has(root)) continue;

    const callStack: Array<{ node: T; iter: Iterator<T> }> = [];
    index.set(root, currentIndex);
    lowLink.set(root, currentIndex);
    currentIndex++;
    tarjanStack.push(root);
    onStack.add(root);
    callStack.push({ node: root, iter: (graph.get(root) ?? new Set<T>()).values() });

    while (callStack.length > 0) {
      const frame = callStack[callStack.length - 1];
      const next = frame.iter.next();

      if (!next.done) {
        const neighbor = next.value;
        if (!index.has(neighbor)) {
          index.set(neighbor, currentIndex);
          lowLink.set(neighbor, currentIndex);
          currentIndex++;
          tarjanStack.push(neighbor);
          onStack.add(neighbor);
          callStack.push({
            node: neighbor,
            iter: (graph.get(neighbor) ?? new Set<T>()).values(),
          });
        } else if (onStack.has(neighbor)) {
          const cur = lowLink.get(frame.node)!;
          const nIdx = index.get(neighbor)!;
          if (nIdx < cur) lowLink.set(frame.node, nIdx);
        }
        continue;
      }

      const node = frame.node;
      if (lowLink.get(node) === index.get(node)) {
        const component: T[] = [];
        let w: T;
        do {
          w = tarjanStack.pop()!;
          onStack.delete(w);
          component.push(w);
        } while (w !== node);
        components.push(component);
      }

      callStack.pop();
      if (callStack.length > 0) {
        const parent = callStack[callStack.length - 1].node;
        const pLow = lowLink.get(parent)!;
        const cLow = lowLink.get(node)!;
        if (cLow < pLow) lowLink.set(parent, cLow);
      }
    }
  }

  return components;
}
