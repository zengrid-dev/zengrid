import { isForbiddenKey } from '../types';
import type { LoweredSqlResult, RuleExpr } from './rule-types';

const SQL_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface SqlLowerOptions {
  /** Optional explicit allow-list of column identifiers. */
  readonly allowedFields?: ReadonlySet<string>;
  /** Placeholder factory (default: `($i) => `$${i}``). */
  readonly placeholder?: (index: number) => string;
  /** SQL dialect for case-insensitive LIKE (`standard` uses LOWER() LIKE LOWER()). */
  readonly dialect?: 'standard' | 'postgres';
}

interface SqlNode {
  readonly sql: string | null;
  readonly exact: boolean;
}

function quoteSqlField(name: string, allowedFields?: ReadonlySet<string>): string {
  if (isForbiddenKey(name) || !SQL_IDENT_RE.test(name)) {
    throw new TypeError(`lowerToSql: unsafe identifier "${name}"`);
  }
  if (allowedFields && !allowedFields.has(name)) {
    throw new TypeError(`lowerToSql: field "${name}" is not in allowedFields`);
  }
  return `"${name}"`;
}

function isNullLiteral(expr: RuleExpr): boolean {
  return expr.op === 'literal' && expr.value === null;
}

/**
 * Lower a FilterAst / RuleExpr into parameterized SQL WHERE syntax.
 * Soundness rule: unsupported OR/NOT branches fall back to a broad prefilter
 * (`1 = 1`) with `requiresResidual: true` and `residual: expr` — zero silent
 * false negatives and zero leaked placeholders.
 */
export function lowerToSql(expr: RuleExpr, opts: SqlLowerOptions = {}): LoweredSqlResult {
  const params: unknown[] = [];
  const limitations: string[] = [];
  const placeholder = opts.placeholder ?? ((i: number) => `$${i}`);
  const dialect = opts.dialect ?? 'standard';

  const pushParam = (v: unknown): string => {
    params.push(v);
    return placeholder(params.length);
  };

  const tryCompile = (node: RuleExpr): SqlNode => {
    const savedLen = params.length;
    const res = compile(node);
    if (res.sql === null) {
      params.length = savedLen;
    }
    return res;
  };

  const compile = (node: RuleExpr): SqlNode => {
    switch (node.op) {
      case 'literal':
        return { sql: pushParam(node.value), exact: true };
      case 'field':
        return { sql: quoteSqlField(node.name, opts.allowedFields), exact: true };
      case 'and': {
        if (node.args.length === 0) return { sql: '1 = 1', exact: true };
        const parts: string[] = [];
        let exact = true;
        for (const arg of node.args) {
          const child = tryCompile(arg);
          if (!child.exact) exact = false;
          if (child.sql !== null) parts.push(child.sql);
          else exact = false;
        }
        if (parts.length === 0) return { sql: null, exact: false };
        const sql = parts.length === 1 ? parts[0] : `(${parts.join(' AND ')})`;
        return { sql, exact };
      }
      case 'or': {
        if (node.args.length === 0) return { sql: '(1 = 0)', exact: true };
        const savedLen = params.length;
        const parts: string[] = [];
        for (const arg of node.args) {
          const child = tryCompile(arg);
          if (child.sql === null || !child.exact) {
            params.length = savedLen;
            limitations.push('Lossy OR branch cannot be safely pushed down — recheck in engine/worker');
            return { sql: null, exact: false };
          }
          parts.push(child.sql);
        }
        const sql = parts.length === 1 ? parts[0] : `(${parts.join(' OR ')})`;
        return { sql, exact: true };
      }
      case 'not': {
        const savedLen = params.length;
        const inner = tryCompile(node.arg);
        if (inner.sql === null || !inner.exact) {
          params.length = savedLen;
          limitations.push('Lossy NOT branch cannot be safely pushed down — recheck in engine/worker');
          return { sql: null, exact: false };
        }
        return { sql: `(NOT ${inner.sql})`, exact: true };
      }
      case 'eq':
      case 'neq': {
        if (isNullLiteral(node.right) || isNullLiteral(node.left)) {
          const target = isNullLiteral(node.right) ? node.left : node.right;
          const t = tryCompile(target);
          if (t.sql === null || !t.exact) return { sql: null, exact: false };
          return { sql: `(${t.sql} ${node.op === 'eq' ? 'IS NULL' : 'IS NOT NULL'})`, exact: true };
        }
        return compileBinary(node.op, node.left, node.right);
      }
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte':
        return compileBinary(node.op, node.left, node.right);
      case 'isNull':
      case 'isNotNull': {
        const a = tryCompile(node.arg);
        if (a.sql === null || !a.exact) return { sql: null, exact: false };
        return { sql: `(${a.sql} ${node.op === 'isNull' ? 'IS NULL' : 'IS NOT NULL'})`, exact: true };
      }
      case 'in': {
        const v = tryCompile(node.value);
        if (v.sql === null || !v.exact) return { sql: null, exact: false };
        if (node.list.length === 0) return { sql: '(1 = 0)', exact: true };
        const nonNull = node.list.filter((item) => item !== null);
        const hasNull = nonNull.length !== node.list.length;
        if (nonNull.length === 0) return { sql: `(${v.sql} IS NULL)`, exact: true };
        const inSql = `(${v.sql} IN (${nonNull.map(pushParam).join(', ')}))`;
        return { sql: hasNull ? `(${inSql} OR (${v.sql} IS NULL))` : inSql, exact: true };
      }
      case 'between': {
        const savedLen = params.length;
        const v = tryCompile(node.value);
        const lo = tryCompile(node.min);
        const hi = tryCompile(node.max);
        if (!v.sql || !lo.sql || !hi.sql || !v.exact || !lo.exact || !hi.exact) {
          params.length = savedLen;
          return { sql: null, exact: false };
        }
        return { sql: `(${v.sql} BETWEEN ${lo.sql} AND ${hi.sql})`, exact: true };
      }
      case 'contains':
      case 'startsWith':
      case 'endsWith': {
        const v = tryCompile(node.value);
        if (!v.sql || !v.exact || node.search.op !== 'literal' || typeof node.search.value !== 'string') {
          limitations.push(`SQL adapter requires literal search string for "${node.op}"`);
          return { sql: null, exact: false };
        }
        const escaped = node.search.value.replace(/[\\%_]/g, '\\$&');
        const pat = node.op === 'contains' ? `%${escaped}%` : node.op === 'startsWith' ? `${escaped}%` : `%${escaped}`;
        const p = pushParam(pat);
        if (node.caseSensitive) return { sql: `(${v.sql} LIKE ${p} ESCAPE '\\')`, exact: true };
        if (dialect === 'postgres') return { sql: `(${v.sql} ILIKE ${p} ESCAPE '\\')`, exact: true };
        return { sql: `(LOWER(${v.sql}) LIKE LOWER(${p}) ESCAPE '\\')`, exact: true };
      }
      default:
        limitations.push(`Unsupported SQL op "${node.op}" — evaluate in engine/worker`);
        return { sql: null, exact: false };
    }
  };

  const compileBinary = (
    op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte',
    left: RuleExpr,
    right: RuleExpr
  ): SqlNode => {
    const savedLen = params.length;
    const l = tryCompile(left);
    const r = tryCompile(right);
    if (!l.sql || !r.sql || !l.exact || !r.exact) {
      params.length = savedLen;
      return { sql: null, exact: false };
    }
    const sqlOp = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
    return { sql: `(${l.sql} ${sqlOp} ${r.sql})`, exact: true };
  };

  const result = tryCompile(expr);
  const requiresResidual = !result.exact || result.sql === null;
  return {
    sql: result.sql ?? '1 = 1',
    params,
    limitations,
    requiresResidual,
    residual: requiresResidual ? expr : null,
  };
}
