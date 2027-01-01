import type { NodeId } from './dependency-graph.interface';

type AdjMap = Map<NodeId, Set<NodeId>>;

/** Iterative memoized longest-path depth (exact on DAG diamonds, cycle-safe, O(V + E)). */
export function computeMaxDepthIterative(dependencies: AdjMap): number {
  const memo = new Map<NodeId, number>();
  const state = new Map<NodeId, number>(); // 1 = visiting, 2 = done
  let maxDepth = 0;

  for (const root of dependencies.keys()) {
    if (memo.has(root)) continue;
    const stack: Array<{ node: NodeId; iter: Iterator<NodeId>; maxChild: number; hasEdge: boolean }> = [
      {
        node: root,
        iter: (dependencies.get(root) ?? new Set<NodeId>()).values(),
        maxChild: 0,
        hasEdge: false,
      },
    ];
    state.set(root, 1);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const next = frame.iter.next();
      if (!next.done) {
        const dep = next.value;
        const cached = memo.get(dep);
        if (cached !== undefined) {
          frame.hasEdge = true;
          if (cached + 1 > frame.maxChild) frame.maxChild = cached + 1;
        } else if (state.get(dep) === 1) {
          continue;
        } else {
          frame.hasEdge = true;
          state.set(dep, 1);
          stack.push({
            node: dep,
            iter: (dependencies.get(dep) ?? new Set<NodeId>()).values(),
            maxChild: 0,
            hasEdge: false,
          });
        }
      } else {
        const depth = frame.hasEdge ? frame.maxChild : 0;
        memo.set(frame.node, depth);
        state.set(frame.node, 2);
        if (depth > maxDepth) maxDepth = depth;
        stack.pop();
        if (stack.length > 0) {
          const parent = stack[stack.length - 1];
          if (depth + 1 > parent.maxChild) parent.maxChild = depth + 1;
        }
      }
    }
  }

  return maxDepth;
}
