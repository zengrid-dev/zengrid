import { isForbiddenKey, isPlainObject } from '../types';

export const ALLOWED_EXPR_KEYS: Record<string, readonly string[]> = {
  literal: ['op', 'value'],
  field: ['op', 'name'],
  and: ['op', 'args'],
  or: ['op', 'args'],
  min: ['op', 'args'],
  max: ['op', 'args'],
  coalesce: ['op', 'args'],
  concat: ['op', 'args'],
  not: ['op', 'arg'],
  isNull: ['op', 'arg'],
  isNotNull: ['op', 'arg'],
  neg: ['op', 'arg'],
  abs: ['op', 'arg'],
  upper: ['op', 'arg'],
  lower: ['op', 'arg'],
  trim: ['op', 'arg'],
  eq: ['op', 'left', 'right'],
  neq: ['op', 'left', 'right'],
  gt: ['op', 'left', 'right'],
  gte: ['op', 'left', 'right'],
  lt: ['op', 'left', 'right'],
  lte: ['op', 'left', 'right'],
  add: ['op', 'left', 'right'],
  sub: ['op', 'left', 'right'],
  mul: ['op', 'left', 'right'],
  div: ['op', 'left', 'right'],
  in: ['op', 'value', 'list'],
  between: ['op', 'value', 'min', 'max'],
  contains: ['op', 'value', 'search', 'caseSensitive'],
  startsWith: ['op', 'value', 'search', 'caseSensitive'],
  endsWith: ['op', 'value', 'search', 'caseSensitive'],
  regex: ['op', 'value', 'pattern', 'flags'],
  round: ['op', 'value', 'decimals'],
  if: ['op', 'condition', 'then', 'else'],
};

export const VALIDATION_KEYS = new Set(['id', 'name', 'kind', 'field', 'condition', 'message', 'severity']);
export const TRANSFORM_KEYS = new Set(['id', 'name', 'kind', 'targetField', 'expr', 'when']);

export function assertSafeDataObject(
  value: unknown,
  context: string,
  allowedKeys?: ReadonlySet<string> | readonly string[]
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new TypeError(`${context}: expected plain JSON object`);
  }
  const allowed = allowedKeys ? (allowedKeys instanceof Set ? allowedKeys : new Set(allowedKeys)) : null;
  for (const key of Object.getOwnPropertyNames(value)) {
    if (isForbiddenKey(key)) {
      throw new TypeError(`${context}: forbidden property "${key}"`);
    }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function' || !desc.enumerable) {
      throw new TypeError(`${context}: property "${key}" must be an enumerable data property`);
    }
    if (allowed && !allowed.has(key)) {
      throw new TypeError(`${context}: unexpected property "${key}"`);
    }
  }
  return value;
}

export function assertPrimitive(value: unknown, context: string): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  throw new TypeError(`${context}: value must be string | finite number | boolean | null`);
}

export function assertDenseArray(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${context}: expected array`);
  for (let i = 0; i < value.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new TypeError(`${context}: sparse array not allowed`);
    }
  }
  return value;
}
