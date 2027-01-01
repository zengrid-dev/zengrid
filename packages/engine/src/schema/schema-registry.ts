import { cloneValue, isForbiddenKey, type ValidationIssue } from '../types';
import { buildJsonSchema, buildSchemaDescriptor } from './schema-describe';
import type {
  ColumnSchema,
  SchemaDefinition,
  SchemaDescriptor,
  UnknownFieldPolicy,
} from './schema-types';
import { compileSafePattern, validateColumnValue } from './schema-validator';

export interface ResolvedField {
  readonly inputField: string;
  readonly canonicalField: string;
  readonly known: boolean;
  readonly aliased: boolean;
  readonly policy: UnknownFieldPolicy;
  readonly visible: boolean;
  readonly warning?: string;
}

/**
 * SchemaRegistry — single source of truth for column types, constraints,
 * sensitivity flags, rename aliases, unknown-field policy, and formatters.
 */
export class SchemaRegistry {
  readonly version: number | string;
  readonly primaryKey: readonly string[];
  readonly unknownFieldPolicy: UnknownFieldPolicy;

  private readonly columnsByField = new Map<string, ColumnSchema>();
  private readonly orderedColumns: ColumnSchema[] = [];
  private readonly aliasMap = new Map<string, string>();
  private readonly compiledPatterns = new Map<string, RegExp | null>();

  constructor(definition: SchemaDefinition) {
    this.version = definition.version ?? 1;
    this.unknownFieldPolicy = definition.unknownFieldPolicy ?? 'preserve';
    const pkList = Array.isArray(definition.primaryKey)
      ? definition.primaryKey
      : [definition.primaryKey];
    if (pkList.length === 0) {
      throw new TypeError('SchemaRegistry: primaryKey must contain at least one field');
    }
    this.primaryKey = Object.freeze([...pkList]);
    for (const col of definition.columns) this.registerColumn(col);
  }

  private registerColumn(col: ColumnSchema): void {
    if (isForbiddenKey(col.field)) throw new TypeError(`SchemaRegistry: forbidden column field "${col.field}"`);
    if (this.columnsByField.has(col.field)) throw new TypeError(`SchemaRegistry: duplicate column field "${col.field}"`);
    const stored: ColumnSchema = Object.freeze({ ...col });
    this.columnsByField.set(col.field, stored);
    this.orderedColumns.push(stored);

    if (col.constraints?.pattern !== undefined) {
      this.compiledPatterns.set(col.field, compileSafePattern(col.constraints.pattern));
    }
    if (col.aliases) {
      for (const alias of col.aliases) {
        if (isForbiddenKey(alias)) throw new TypeError(`SchemaRegistry: forbidden alias "${alias}"`);
        if (this.columnsByField.has(alias) || this.aliasMap.has(alias)) {
          throw new TypeError(`SchemaRegistry: alias "${alias}" conflicts with an existing field or alias`);
        }
        this.aliasMap.set(alias, col.field);
      }
    }
  }

  getColumn(field: string): ColumnSchema | undefined {
    return this.columnsByField.get(field) ?? this.columnsByField.get(this.aliasMap.get(field) ?? '');
  }

  getColumns(): readonly ColumnSchema[] {
    return this.orderedColumns;
  }

  /** Resolve a field name or migration alias according to unknownFieldPolicy. */
  resolveField(field: string): ResolvedField {
    if (isForbiddenKey(field)) {
      return { inputField: field, canonicalField: field, known: false, aliased: false, policy: 'hide', visible: false, warning: `Forbidden field "${field}" ignored` };
    }
    if (this.columnsByField.has(field)) {
      return { inputField: field, canonicalField: field, known: true, aliased: false, policy: this.unknownFieldPolicy, visible: true };
    }
    const target = this.aliasMap.get(field);
    if (target) {
      return { inputField: field, canonicalField: target, known: true, aliased: true, policy: this.unknownFieldPolicy, visible: true };
    }
    return {
      inputField: field,
      canonicalField: field,
      known: false,
      aliased: false,
      policy: this.unknownFieldPolicy,
      visible: this.unknownFieldPolicy !== 'hide',
      warning: this.unknownFieldPolicy === 'warn' ? `Unknown field "${field}"` : undefined,
    };
  }

  /** Normalize a row's aliased keys and apply unknownFieldPolicy. */
  normalizeRow(row: Record<string, unknown>): { row: Record<string, unknown>; warnings: string[] } {
    const out: Record<string, unknown> = {};
    const warnings: string[] = [];
    for (const key of Object.keys(row)) {
      const info = this.resolveField(key);
      if (info.warning) warnings.push(info.warning);
      if (!info.visible || (info.aliased && info.canonicalField in out)) continue;
      out[info.canonicalField] = row[key];
    }
    return { row: out, warnings };
  }

  validateValue(field: string, value: unknown, row?: Record<string, unknown>): ValidationIssue[] {
    const info = this.resolveField(field);
    if (!info.known) {
      return this.unknownFieldPolicy === 'warn'
        ? [{ code: 'UNKNOWN_FIELD', field, message: `Unknown field "${field}"`, severity: 'warning' }]
        : [];
    }
    const col = this.columnsByField.get(info.canonicalField)!;
    return validateColumnValue(col, value, this.compiledPatterns.get(col.field), row);
  }

  validateRow(row: Record<string, unknown>): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    const seen = new Set<string>();
    for (const key of Object.keys(row)) {
      const info = this.resolveField(key);
      if (!info.known) {
        if (this.unknownFieldPolicy === 'warn') {
          issues.push({ code: 'UNKNOWN_FIELD', field: key, message: `Unknown field "${key}"`, severity: 'warning' });
        }
        continue;
      }
      seen.add(info.canonicalField);
      const col = this.columnsByField.get(info.canonicalField)!;
      issues.push(...validateColumnValue(col, row[key], this.compiledPatterns.get(col.field), row));
    }
    for (const col of this.orderedColumns) {
      if (!seen.has(col.field) && col.constraints?.required) {
        issues.push({ code: 'REQUIRED', field: col.field, message: `Field "${col.field}" is required`, severity: 'error' });
      }
    }
    return issues;
  }

  formatValue(field: string, value: unknown): string {
    const col = this.getColumn(field);
    if (col?.format) return col.format(value);
    return value === null || value === undefined ? '' : String(value);
  }

  /** Redact `pii` and `restricted` fields before external LLM or audit export. */
  redactRow(row: Record<string, unknown>, replacement = '[REDACTED]'): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(row)) {
      if (isForbiddenKey(key)) continue;
      const col = this.getColumn(key);
      out[key] = col && (col.sensitivity === 'pii' || col.sensitivity === 'restricted') ? replacement : cloneValue(row[key]);
    }
    return out;
  }

  describeSchema(): SchemaDescriptor {
    return buildSchemaDescriptor(this.version, this.primaryKey, this.unknownFieldPolicy, this.orderedColumns, this.aliasMap);
  }

  toJsonSchema(): Record<string, unknown> {
    return buildJsonSchema(this.orderedColumns, this.unknownFieldPolicy);
  }
}
