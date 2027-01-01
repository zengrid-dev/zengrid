import type { ValidationIssue } from '../types';
import type { ColumnSchema } from './schema-types';

const MAX_REGEX_LENGTH = 256;
const MAX_PATTERN_CACHE_SIZE = 256;
const NESTED_QUANTIFIER_RE =
  /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+(?:,\d*)?\})(?:[^()\\]|\\.)*\)\s*[+*{]/;
const BACKREF_RE = /\\[1-9]/;
const ALLOWED_REGEX_FLAGS = new Set(['i', 'm', 's', 'u']);
const patternCache = new Map<string, RegExp>();

function normalizeSafeFlags(flags: string | undefined): string | null {
  if (flags === undefined || flags === '') return '';
  const seen = new Set<string>();
  for (const ch of flags) {
    if (!ALLOWED_REGEX_FLAGS.has(ch) || seen.has(ch)) return null;
    seen.add(ch);
  }
  return Array.from(seen).sort().join('');
}

/**
 * Rejects overly long, nested-quantifier, backreference, or stateful-flag
 * regexes (ReDoS guard) and caches compiled RegExp instances.
 */
export function compileSafePattern(pattern: string, flags?: string): RegExp | null {
  if (typeof pattern !== 'string' || pattern.length === 0 || pattern.length > MAX_REGEX_LENGTH) {
    return null;
  }
  if (NESTED_QUANTIFIER_RE.test(pattern) || BACKREF_RE.test(pattern)) return null;
  const safeFlags = normalizeSafeFlags(flags);
  if (safeFlags === null) return null;

  const key = `${safeFlags}\0${pattern}`;
  const cached = patternCache.get(key);
  if (cached) return cached;

  try {
    const compiled = new RegExp(pattern, safeFlags);
    if (patternCache.size >= MAX_PATTERN_CACHE_SIZE) {
      const oldest = patternCache.keys().next().value;
      if (oldest !== undefined) patternCache.delete(oldest);
    }
    patternCache.set(key, compiled);
    return compiled;
  } catch {
    return null;
  }
}

function isValidDateValue(value: unknown): boolean {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value === 'string') return value.trim().length > 0 && !Number.isNaN(Date.parse(value));
  if (typeof value === 'number') return Number.isFinite(value);
  return false;
}

function issue(
  code: string,
  field: string,
  message: string,
  severity: 'error' | 'warning' = 'error'
): ValidationIssue {
  return { code, field, message, severity };
}

/** Validate a single value against a ColumnSchema and optional precompiled regex. */
export function validateColumnValue(
  col: ColumnSchema,
  value: unknown,
  compiledPattern: RegExp | null | undefined,
  row?: Record<string, unknown>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const constraints = col.constraints;
  const nullable = col.nullable ?? !constraints?.required;
  const isMissing = value === undefined || value === null || (typeof value === 'string' && constraints?.required && value.length === 0);

  if (isMissing) {
    if (constraints?.required) {
      issues.push(issue('REQUIRED', col.field, `Field "${col.field}" is required`));
    } else if (!nullable && (value === null || value === undefined)) {
      issues.push(issue('NOT_NULLABLE', col.field, `Field "${col.field}" cannot be null or undefined`));
    }
    return issues;
  }

  switch (col.type) {
    case 'string':
      if (typeof value !== 'string') {
        issues.push(issue('TYPE_STRING', col.field, `Expected string for "${col.field}"`));
      } else {
        if (constraints?.minLength !== undefined && value.length < constraints.minLength) {
          issues.push(issue('MIN_LENGTH', col.field, `"${col.field}" length must be >= ${constraints.minLength}`));
        }
        if (constraints?.maxLength !== undefined && value.length > constraints.maxLength) {
          issues.push(issue('MAX_LENGTH', col.field, `"${col.field}" length must be <= ${constraints.maxLength}`));
        }
        if (constraints?.pattern !== undefined) {
          if (!compiledPattern) {
            issues.push(issue('UNSAFE_PATTERN', col.field, `Pattern for "${col.field}" is invalid or unsafe`));
          } else if (!compiledPattern.test(value)) {
            issues.push(issue('PATTERN', col.field, `"${col.field}" does not match required pattern`));
          }
        }
      }
      break;
    case 'number':
      if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
        issues.push(issue('TYPE_NUMBER', col.field, `Expected finite number for "${col.field}"`));
      } else {
        if (constraints?.integer && !Number.isInteger(value)) {
          issues.push(issue('INTEGER', col.field, `"${col.field}" must be an integer`));
        }
        if (constraints?.min !== undefined && value < constraints.min) {
          issues.push(issue('MIN', col.field, `"${col.field}" must be >= ${constraints.min}`));
        }
        if (constraints?.max !== undefined && value > constraints.max) {
          issues.push(issue('MAX', col.field, `"${col.field}" must be <= ${constraints.max}`));
        }
      }
      break;
    case 'boolean':
      if (typeof value !== 'boolean') {
        issues.push(issue('TYPE_BOOLEAN', col.field, `Expected boolean for "${col.field}"`));
      }
      break;
    case 'date':
      if (!isValidDateValue(value)) {
        issues.push(issue('TYPE_DATE', col.field, `Expected valid date for "${col.field}"`));
      }
      break;
    case 'enum':
      if (!col.enumValues || !col.enumValues.includes(value as string | number | boolean)) {
        issues.push(issue('ENUM', col.field, `"${col.field}" must be one of the allowed enum values`));
      }
      break;
    case 'json':
      break;
  }

  if (col.validate) {
    const customIssue = col.validate(value, row);
    if (customIssue) issues.push(customIssue);
  }

  return issues;
}
