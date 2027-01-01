import type { LoweredGraphQLResult, RuleExpr } from './rule-types';

interface GqlNode {
  readonly filter: Record<string, unknown> | null;
  readonly exact: boolean;
}

/**
 * Lower a FilterAst into a GraphQL-style `where` object.
 * Lossy OR/NOT branches fall back safely to `{}` with `requiresResidual: true`
 * and `residual: expr` so no matching rows are silently dropped.
 */
export function lowerToGraphQL(expr: RuleExpr): LoweredGraphQLResult {
  const limitations: string[] = [];

  const compile = (node: RuleExpr): GqlNode => {
    switch (node.op) {
      case 'and': {
        if (node.args.length === 0) return { filter: {}, exact: true };
        const lowered: Record<string, unknown>[] = [];
        let exact = true;
        for (const arg of node.args) {
          const child = compile(arg);
          if (!child.exact) exact = false;
          if (child.filter !== null) lowered.push(child.filter);
          else exact = false;
        }
        if (lowered.length === 0) return { filter: null, exact: false };
        return { filter: { AND: lowered }, exact };
      }
      case 'or': {
        if (node.args.length === 0) return { filter: { OR: [] }, exact: true };
        const lowered: Record<string, unknown>[] = [];
        for (const arg of node.args) {
          const child = compile(arg);
          if (child.filter === null || !child.exact) {
            limitations.push('Lossy OR branch cannot be safely pushed down — recheck in engine/worker');
            return { filter: null, exact: false };
          }
          lowered.push(child.filter);
        }
        return { filter: { OR: lowered }, exact: true };
      }
      case 'not': {
        const inner = compile(node.arg);
        if (inner.filter === null || !inner.exact) {
          limitations.push('Lossy NOT branch cannot be safely pushed down — recheck in engine/worker');
          return { filter: null, exact: false };
        }
        return { filter: { NOT: inner.filter }, exact: true };
      }
      case 'eq':
      case 'neq': {
        if (node.left.op !== 'field' || node.right.op !== 'literal') {
          limitations.push(`GraphQL adapter requires field <op> literal for "${node.op}"`);
          return { filter: null, exact: false };
        }
        if (node.right.value === null) {
          return { filter: { [node.left.name]: { isNull: node.op === 'eq' } }, exact: true };
        }
        const key = node.op === 'eq' ? 'eq' : 'ne';
        return { filter: { [node.left.name]: { [key]: node.right.value } }, exact: true };
      }
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte': {
        if (node.left.op !== 'field' || node.right.op !== 'literal') {
          limitations.push(`GraphQL adapter requires field <op> literal for "${node.op}"`);
          return { filter: null, exact: false };
        }
        return { filter: { [node.left.name]: { [node.op]: node.right.value } }, exact: true };
      }
      case 'in':
        if (node.value.op !== 'field') {
          limitations.push('GraphQL adapter requires field LHS for "in"');
          return { filter: null, exact: false };
        }
        return { filter: { [node.value.name]: { in: [...node.list] } }, exact: true };
      case 'contains':
      case 'startsWith':
      case 'endsWith':
        if (node.value.op !== 'field' || node.search.op !== 'literal') {
          limitations.push(`GraphQL adapter requires field + literal for "${node.op}"`);
          return { filter: null, exact: false };
        }
        return { filter: { [node.value.name]: { [node.op]: node.search.value } }, exact: true };
      case 'isNull':
      case 'isNotNull':
        if (node.arg.op !== 'field') {
          limitations.push(`GraphQL adapter requires field argument for "${node.op}"`);
          return { filter: null, exact: false };
        }
        return { filter: { [node.arg.name]: { isNull: node.op === 'isNull' } }, exact: true };
      default:
        limitations.push(`Unsupported GraphQL op "${node.op}" — evaluate in engine/worker`);
        return { filter: null, exact: false };
    }
  };

  const result = compile(expr);
  const requiresResidual = !result.exact || result.filter === null;
  return {
    filter: result.filter ?? {},
    limitations,
    requiresResidual,
    residual: requiresResidual ? expr : null,
  };
}
