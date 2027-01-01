import { compileSafePattern } from '../schema/schema-validator';
import { isForbiddenKey } from '../types';
import {
  ALLOWED_EXPR_KEYS,
  TRANSFORM_KEYS,
  VALIDATION_KEYS,
  assertDenseArray,
  assertPrimitive,
  assertSafeDataObject,
} from './rule-schema-keys';
import type { RuleExpr, RuleIR } from './rule-types';

const MAX_DEPTH = 32;
const MAX_NODES = 1024;

function validateExpr(value: unknown, depth: number, state: { nodes: number }): void {
  if (depth > MAX_DEPTH) throw new RangeError(`RuleIR validation exceeded max depth of ${MAX_DEPTH}`);
  if (++state.nodes > MAX_NODES) throw new RangeError(`RuleIR validation exceeded max node count of ${MAX_NODES}`);

  const obj = assertSafeDataObject(value, 'RuleExpr');
  const op = obj.op;
  if (typeof op !== 'string' || !Object.prototype.hasOwnProperty.call(ALLOWED_EXPR_KEYS, op)) {
    throw new TypeError(`RuleExpr: unsupported op "${String(op)}"`);
  }
  assertSafeDataObject(obj, `RuleExpr(${op})`, ALLOWED_EXPR_KEYS[op]);

  switch (op) {
    case 'literal':
      assertPrimitive(obj.value, 'RuleExpr literal');
      return;
    case 'field':
      if (typeof obj.name !== 'string' || obj.name.length === 0 || isForbiddenKey(obj.name)) {
        throw new TypeError(`RuleExpr field: invalid field name "${String(obj.name)}"`);
      }
      return;
    case 'and':
    case 'or':
    case 'min':
    case 'max':
    case 'coalesce':
    case 'concat':
      for (const item of assertDenseArray(obj.args, `RuleExpr ${op}.args`)) validateExpr(item, depth + 1, state);
      return;
    case 'not':
    case 'isNull':
    case 'isNotNull':
    case 'neg':
    case 'abs':
    case 'upper':
    case 'lower':
    case 'trim':
      validateExpr(obj.arg, depth + 1, state);
      return;
    case 'eq':
    case 'neq':
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
    case 'add':
    case 'sub':
    case 'mul':
    case 'div':
      validateExpr(obj.left, depth + 1, state);
      validateExpr(obj.right, depth + 1, state);
      return;
    case 'in':
      validateExpr(obj.value, depth + 1, state);
      for (const item of assertDenseArray(obj.list, 'RuleExpr in.list')) {
        assertPrimitive(item, 'RuleExpr in.list item');
      }
      return;
    case 'between':
      validateExpr(obj.value, depth + 1, state);
      validateExpr(obj.min, depth + 1, state);
      validateExpr(obj.max, depth + 1, state);
      return;
    case 'contains':
    case 'startsWith':
    case 'endsWith':
      validateExpr(obj.value, depth + 1, state);
      validateExpr(obj.search, depth + 1, state);
      if (obj.caseSensitive !== undefined && typeof obj.caseSensitive !== 'boolean') {
        throw new TypeError(`RuleExpr ${op}: caseSensitive must be boolean`);
      }
      return;
    case 'regex':
      validateExpr(obj.value, depth + 1, state);
      if (typeof obj.pattern !== 'string') throw new TypeError('RuleExpr regex: pattern must be a string');
      if (obj.flags !== undefined && typeof obj.flags !== 'string') {
        throw new TypeError('RuleExpr regex: flags must be a string');
      }
      if (!compileSafePattern(obj.pattern, obj.flags)) {
        throw new TypeError(`RuleExpr regex: unsafe or invalid pattern "${obj.pattern}"`);
      }
      return;
    case 'round':
      validateExpr(obj.value, depth + 1, state);
      if (
        obj.decimals !== undefined &&
        (typeof obj.decimals !== 'number' || !Number.isInteger(obj.decimals) || obj.decimals < 0 || obj.decimals > 12)
      ) {
        throw new TypeError('RuleExpr round: decimals must be an integer in [0, 12]');
      }
      return;
    case 'if':
      validateExpr(obj.condition, depth + 1, state);
      validateExpr(obj.then, depth + 1, state);
      validateExpr(obj.else, depth + 1, state);
      return;
  }
}

/** Recursively validate that an unknown value is a safe, pure-data RuleExpr. */
export function assertRuleExpr(value: unknown, depth = 0): asserts value is RuleExpr {
  validateExpr(value, depth, { nodes: 0 });
}

/** Validate a full RuleIR (validation or transform) record. */
export function assertRuleIR(value: unknown): asserts value is RuleIR {
  const obj = assertSafeDataObject(value, 'RuleIR');
  if (typeof obj.id !== 'string' || obj.id.length === 0) throw new TypeError('RuleIR: missing id');
  if (typeof obj.name !== 'string') throw new TypeError('RuleIR: missing name');
  if (obj.kind === 'validation') {
    assertSafeDataObject(obj, 'RuleIR validation', VALIDATION_KEYS);
    if (obj.field !== undefined && (typeof obj.field !== 'string' || obj.field.length === 0 || isForbiddenKey(obj.field))) {
      throw new TypeError('RuleIR validation: invalid field');
    }
    assertRuleExpr(obj.condition);
    if (typeof obj.message !== 'string') throw new TypeError('RuleIR validation: missing message');
    if (obj.severity !== 'error' && obj.severity !== 'warning') {
      throw new TypeError('RuleIR validation: severity must be "error" | "warning"');
    }
    return;
  }
  if (obj.kind === 'transform') {
    assertSafeDataObject(obj, 'RuleIR transform', TRANSFORM_KEYS);
    if (typeof obj.targetField !== 'string' || obj.targetField.length === 0 || isForbiddenKey(obj.targetField)) {
      throw new TypeError('RuleIR transform: invalid targetField');
    }
    assertRuleExpr(obj.expr);
    if (obj.when !== undefined) assertRuleExpr(obj.when);
    return;
  }
  throw new TypeError(`RuleIR: unsupported kind "${String(obj.kind)}"`);
}

export function serializeRuleIR(rule: RuleIR): string {
  assertRuleIR(rule);
  return JSON.stringify(rule);
}

export function parseRuleIR(json: string): RuleIR {
  const parsed: unknown = JSON.parse(json);
  assertRuleIR(parsed);
  return parsed;
}
