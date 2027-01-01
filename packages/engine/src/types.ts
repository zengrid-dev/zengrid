import { canonicalKey, encodeCompositeKey } from '@zengrid/shared';

/** Primitive component accepted inside a stable RowId or composite key. */
export type RowIdPrimitive = string | number | bigint;

/** Stable row identifier independent of view order (sort/filter/page). */
export type RowId = RowIdPrimitive | readonly RowIdPrimitive[];

/** Optimistic concurrency token (numeric revision or server ETag). */
export type RowVersion = string | number;

/** Generic record backing a row in the SparseDataPlane. */
export type DataRow = Record<string, unknown>;

/** Origin of a proposed or committed mutation. */
export type PatchOrigin =
  | 'human'
  | 'ai'
  | 'rule'
  | 'import'
  | 'formula'
  | 'paste'
  | 'autofill'
  | 'system';

/** Lifecycle state of a staged patch inside PatchOverlay. */
export type PatchStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'error'
  | 'conflict'
  | 'committed';

/** Structured validation error/warning attached to a field or patch. */
export interface ValidationIssue {
  readonly code: string;
  readonly field: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
  readonly ruleId?: string;
}

/** Forbidden object property names guarded across schema and rule parsing. */
export const FORBIDDEN_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

/** Returns true when a key is unsafe for dynamic property access/mutation. */
export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key);
}

/** Encode a primitive or composite RowId into a collision-free canonical key. */
export function encodeRowKey(rowId: RowId): string {
  if (Array.isArray(rowId)) {
    if (rowId.length === 0) {
      throw new TypeError('encodeRowKey: composite RowId must not be empty');
    }
    return encodeCompositeKey(rowId);
  }
  return canonicalKey(rowId);
}

/** Encode a composite (rowKey, field) patch cell key without delimiter collisions. */
export function encodePatchCellKey(rowKey: string, field: string): string {
  return encodeCompositeKey([rowKey, field]);
}

/** Safe shallow check for plain JSON-like objects (excludes arrays, Dates, null). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Deep-clone JSON-serializable values without losing Dates/bigints. */
export function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => cloneValue(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (isForbiddenKey(key)) continue;
    out[key] = cloneValue((value as Record<string, unknown>)[key]);
  }
  return out as T;
}
