import type { ValidationIssue } from '../types';

/** Supported semantic column types in SchemaRegistry. */
export type ColumnDataType = 'string' | 'number' | 'boolean' | 'date' | 'enum' | 'json';

/** Data sensitivity classification used for PII redaction and audit guards. */
export type DataSensitivity = 'public' | 'internal' | 'pii' | 'restricted';

/** Policy applied when a row or patch references a field not in the schema. */
export type UnknownFieldPolicy = 'preserve' | 'hide' | 'warn';

/** Declarative, JSON-serializable column constraints. */
export interface ColumnConstraints {
  readonly required?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly integer?: boolean;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
}

/** Declarative formatter descriptor (safe data, no executable callbacks). */
export interface ColumnFormatterDescriptor {
  readonly kind: 'number' | 'currency' | 'percent' | 'date' | 'datetime' | 'boolean' | 'enum' | 'custom';
  readonly format?: string;
  readonly locale?: string;
  readonly currency?: string;
  readonly precision?: number;
}

/** Single column schema definition. */
export interface ColumnSchema {
  readonly field: string;
  readonly type: ColumnDataType;
  readonly label?: string;
  readonly description?: string;
  readonly nullable?: boolean;
  readonly readonly?: boolean;
  readonly enumValues?: readonly (string | number | boolean)[];
  readonly constraints?: ColumnConstraints;
  readonly sensitivity?: DataSensitivity;
  readonly formatter?: ColumnFormatterDescriptor;
  /** Migration / rename aliases mapped to this canonical field name. */
  readonly aliases?: readonly string[];
  readonly defaultValue?: unknown;
  /** Optional runtime formatter hook (excluded from serialized describeSchema()). */
  readonly format?: (value: unknown) => string;
  /** Optional runtime validator hook (excluded from serialized describeSchema()). */
  readonly validate?: (value: unknown, row?: Record<string, unknown>) => ValidationIssue | null;
}

/** Input definition for constructing a SchemaRegistry. */
export interface SchemaDefinition {
  readonly version?: number | string;
  readonly primaryKey: string | readonly string[];
  readonly columns: readonly ColumnSchema[];
  readonly unknownFieldPolicy?: UnknownFieldPolicy;
}

/** Pure JSON-serializable column descriptor returned by describeSchema(). */
export interface ColumnSchemaDescriptor {
  readonly field: string;
  readonly type: ColumnDataType;
  readonly label?: string;
  readonly description?: string;
  readonly nullable: boolean;
  readonly readonly: boolean;
  readonly enumValues?: readonly (string | number | boolean)[];
  readonly constraints?: ColumnConstraints;
  readonly sensitivity: DataSensitivity;
  readonly formatter?: ColumnFormatterDescriptor;
  readonly aliases: readonly string[];
  readonly defaultValue?: unknown;
}

/** Pure JSON-serializable schema descriptor for UI, filters, MCP, and LLMs. */
export interface SchemaDescriptor {
  readonly version: number | string;
  readonly primaryKey: readonly string[];
  readonly unknownFieldPolicy: UnknownFieldPolicy;
  readonly columns: readonly ColumnSchemaDescriptor[];
  readonly aliases: Readonly<Record<string, string>>;
  readonly piiFields: readonly string[];
  readonly restrictedFields: readonly string[];
}
