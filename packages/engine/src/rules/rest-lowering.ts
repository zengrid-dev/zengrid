import type { LoweredRestResult, RuleExpr } from './rule-types';

/**
 * Lower a FilterAst into flat REST query parameters with explicit limitations
 * and residual recheck signaling when keys repeat, null is ambiguous, or ops
 * cannot be represented losslessly.
 */
export function lowerToRest(expr: RuleExpr): LoweredRestResult {
  const query: Record<string, string> = {};
  const limitations: string[] = [];
  let requiresResidual = false;

  const setQuery = (key: string, value: string): void => {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      requiresResidual = true;
      limitations.push(`Repeated REST query key "${key}" cannot be flattened — recheck in engine/worker`);
      return;
    }
    query[key] = value;
  };

  const visit = (node: RuleExpr): void => {
    if (node.op === 'and') {
      node.args.forEach(visit);
      return;
    }
    if (node.op === 'isNull' && node.arg.op === 'field') {
      setQuery(`filter[${node.arg.name}][isNull]`, 'true');
      return;
    }
    if (node.op === 'isNotNull' && node.arg.op === 'field') {
      setQuery(`filter[${node.arg.name}][isNotNull]`, 'true');
      return;
    }
    if (
      (node.op === 'eq' || node.op === 'neq' || node.op === 'gt' || node.op === 'gte' || node.op === 'lt' || node.op === 'lte') &&
      node.left.op === 'field' &&
      node.right.op === 'literal'
    ) {
      if (node.right.value === null) {
        if (node.op === 'eq') {
          setQuery(`filter[${node.left.name}][isNull]`, 'true');
          return;
        }
        if (node.op === 'neq') {
          setQuery(`filter[${node.left.name}][isNotNull]`, 'true');
          return;
        }
        requiresResidual = true;
        limitations.push(`REST flat query cannot represent "${node.op}" with null — recheck in engine/worker`);
        return;
      }
      const suffix = node.op === 'eq' ? '' : `[${node.op}]`;
      setQuery(`filter[${node.left.name}]${suffix}`, String(node.right.value));
      return;
    }
    if (node.op === 'in' && node.value.op === 'field') {
      if (node.list.some((v) => v === null || (typeof v === 'string' && v.includes(',')))) {
        requiresResidual = true;
        limitations.push(`REST comma-joined "in" for "${node.value.name}" is ambiguous — recheck in engine/worker`);
        return;
      }
      setQuery(`filter[${node.value.name}][in]`, node.list.map((v) => String(v)).join(','));
      return;
    }
    requiresResidual = true;
    limitations.push(`REST flat query cannot faithfully represent "${node.op}" — evaluate in engine/worker`);
  };

  visit(expr);
  return {
    query,
    limitations,
    requiresResidual,
    residual: requiresResidual ? expr : null,
  };
}
