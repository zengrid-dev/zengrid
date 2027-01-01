import { compareSemantic, semanticEquals } from '@zengrid/shared';
import { isForbiddenKey } from '../types';
import { compileSafePattern } from '../schema/schema-validator';
import type { RuleExpr } from './rule-types';

const DEFAULT_MAX_DEPTH = 32;
const compiledRegexCache = new WeakMap<object, RegExp>();

export interface RuleEvalOptions {
  readonly maxDepth?: number;
  readonly caseSensitive?: boolean;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function getCompiledRegex(expr: Extract<RuleExpr, { op: 'regex' }>): RegExp {
  const cached = compiledRegexCache.get(expr);
  if (cached) return cached;
  const compiled = compileSafePattern(expr.pattern, expr.flags);
  if (!compiled) throw new TypeError(`RuleIR: unsafe or invalid regex pattern "${expr.pattern}"`);
  compiledRegexCache.set(expr, compiled);
  return compiled;
}

function evalStringOp(
  expr: Extract<RuleExpr, { op: 'contains' | 'startsWith' | 'endsWith' }>,
  row: Record<string, unknown>,
  depth: number,
  maxDepth: number
): boolean {
  const val = evaluate(expr.value, row, depth + 1, maxDepth);
  const search = evaluate(expr.search, row, depth + 1, maxDepth);
  if (typeof val !== 'string' || typeof search !== 'string') return false;
  const cs = expr.caseSensitive ?? false;
  const lhs = cs ? val : val.toLowerCase();
  const rhs = cs ? search : search.toLowerCase();
  if (expr.op === 'contains') return lhs.includes(rhs);
  if (expr.op === 'startsWith') return lhs.startsWith(rhs);
  return lhs.endsWith(rhs);
}

/**
 * Safely evaluate a pure-data RuleExpr against a row record.
 * Uses semantic comparators, lazy `if` branches, ReDoS-safe regexes,
 * prototype-key blocking, and bounded recursion depth.
 */
export function evaluateRuleExpr(
  expr: RuleExpr,
  row: Record<string, unknown>,
  options: RuleEvalOptions = {}
): unknown {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  return evaluate(expr, row, 0, maxDepth);
}

/** Evaluate a RuleExpr as a boolean predicate (FilterAst). */
export function evaluateFilterAst(
  ast: RuleExpr,
  row: Record<string, unknown>,
  options: RuleEvalOptions = {}
): boolean {
  return Boolean(evaluateRuleExpr(ast, row, options));
}

function evaluate(
  expr: RuleExpr,
  row: Record<string, unknown>,
  depth: number,
  maxDepth: number
): unknown {
  if (depth > maxDepth) {
    throw new RangeError(`RuleIR evaluation exceeded max depth of ${maxDepth}`);
  }

  switch (expr.op) {
    case 'literal':
      return expr.value;
    case 'field':
      if (isForbiddenKey(expr.name)) {
        throw new TypeError(`RuleIR: forbidden field access "${expr.name}"`);
      }
      return Object.prototype.hasOwnProperty.call(row, expr.name) ? row[expr.name] : undefined;
    case 'and':
      for (const arg of expr.args) {
        if (!evaluate(arg, row, depth + 1, maxDepth)) return false;
      }
      return true;
    case 'or':
      for (const arg of expr.args) {
        if (evaluate(arg, row, depth + 1, maxDepth)) return true;
      }
      return false;
    case 'not':
      return !evaluate(expr.arg, row, depth + 1, maxDepth);
    case 'eq':
      return semanticEquals(evaluate(expr.left, row, depth + 1, maxDepth), evaluate(expr.right, row, depth + 1, maxDepth));
    case 'neq':
      return !semanticEquals(evaluate(expr.left, row, depth + 1, maxDepth), evaluate(expr.right, row, depth + 1, maxDepth));
    case 'gt':
      return compareSemantic(evaluate(expr.left, row, depth + 1, maxDepth), evaluate(expr.right, row, depth + 1, maxDepth)) > 0;
    case 'gte':
      return compareSemantic(evaluate(expr.left, row, depth + 1, maxDepth), evaluate(expr.right, row, depth + 1, maxDepth)) >= 0;
    case 'lt':
      return compareSemantic(evaluate(expr.left, row, depth + 1, maxDepth), evaluate(expr.right, row, depth + 1, maxDepth)) < 0;
    case 'lte':
      return compareSemantic(evaluate(expr.left, row, depth + 1, maxDepth), evaluate(expr.right, row, depth + 1, maxDepth)) <= 0;
    case 'in': {
      const target = evaluate(expr.value, row, depth + 1, maxDepth);
      return expr.list.some((item) => semanticEquals(target, item));
    }
    case 'between': {
      const v = evaluate(expr.value, row, depth + 1, maxDepth);
      const lo = evaluate(expr.min, row, depth + 1, maxDepth);
      const hi = evaluate(expr.max, row, depth + 1, maxDepth);
      return compareSemantic(v, lo) >= 0 && compareSemantic(v, hi) <= 0;
    }
    case 'contains':
    case 'startsWith':
    case 'endsWith':
      return evalStringOp(expr, row, depth, maxDepth);
    case 'isNull': {
      const v = evaluate(expr.arg, row, depth + 1, maxDepth);
      return v === null || v === undefined;
    }
    case 'isNotNull': {
      const v = evaluate(expr.arg, row, depth + 1, maxDepth);
      return v !== null && v !== undefined;
    }
    case 'regex': {
      const re = getCompiledRegex(expr);
      const v = evaluate(expr.value, row, depth + 1, maxDepth);
      return typeof v === 'string' && re.test(v);
    }
    case 'add':
    case 'sub':
    case 'mul':
    case 'div': {
      const l = toFiniteNumber(evaluate(expr.left, row, depth + 1, maxDepth));
      const r = toFiniteNumber(evaluate(expr.right, row, depth + 1, maxDepth));
      if (l === null || r === null) return null;
      if (expr.op === 'add') return l + r;
      if (expr.op === 'sub') return l - r;
      if (expr.op === 'mul') return l * r;
      return r === 0 ? null : l / r;
    }
    case 'neg': {
      const n = toFiniteNumber(evaluate(expr.arg, row, depth + 1, maxDepth));
      return n === null ? null : -n;
    }
    case 'abs': {
      const n = toFiniteNumber(evaluate(expr.arg, row, depth + 1, maxDepth));
      return n === null ? null : Math.abs(n);
    }
    case 'round': {
      const n = toFiniteNumber(evaluate(expr.value, row, depth + 1, maxDepth));
      if (n === null) return null;
      const factor = 10 ** Math.max(0, Math.min(12, expr.decimals ?? 0));
      return Math.round((n + Number.EPSILON) * factor) / factor;
    }
    case 'min':
    case 'max': {
      let best: number | null = null;
      for (const arg of expr.args) {
        const n = toFiniteNumber(evaluate(arg, row, depth + 1, maxDepth));
        if (n === null) continue;
        if (best === null || (expr.op === 'min' ? n < best : n > best)) best = n;
      }
      return best;
    }
    case 'coalesce':
      for (const arg of expr.args) {
        const v = evaluate(arg, row, depth + 1, maxDepth);
        if (v !== null && v !== undefined) return v;
      }
      return null;
    case 'concat':
      return expr.args
        .map((arg) => {
          const v = evaluate(arg, row, depth + 1, maxDepth);
          return v === null || v === undefined ? '' : String(v);
        })
        .join('');
    case 'upper':
    case 'lower':
    case 'trim': {
      const v = evaluate(expr.arg, row, depth + 1, maxDepth);
      if (typeof v !== 'string') return null;
      return expr.op === 'upper' ? v.toUpperCase() : expr.op === 'lower' ? v.toLowerCase() : v.trim();
    }
    case 'if':
      // Lazy evaluation: only evaluate the taken branch.
      return evaluate(expr.condition, row, depth + 1, maxDepth)
        ? evaluate(expr.then, row, depth + 1, maxDepth)
        : evaluate(expr.else, row, depth + 1, maxDepth);
  }
}
