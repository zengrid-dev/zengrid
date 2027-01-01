import { cloneValue } from '../types';
import type {
  ColumnSchema,
  ColumnSchemaDescriptor,
  SchemaDescriptor,
  UnknownFieldPolicy,
} from './schema-types';

/** Build a pure JSON-serializable SchemaDescriptor from registered columns. */
export function buildSchemaDescriptor(
  version: number | string,
  primaryKey: readonly string[],
  unknownFieldPolicy: UnknownFieldPolicy,
  orderedColumns: readonly ColumnSchema[],
  aliasMap: ReadonlyMap<string, string>
): SchemaDescriptor {
  const aliases: Record<string, string> = {};
  for (const [alias, target] of aliasMap.entries()) aliases[alias] = target;
  const piiFields: string[] = [];
  const restrictedFields: string[] = [];

  const columns: ColumnSchemaDescriptor[] = orderedColumns.map((col) => {
    const sensitivity = col.sensitivity ?? 'internal';
    if (sensitivity === 'pii') piiFields.push(col.field);
    if (sensitivity === 'restricted') restrictedFields.push(col.field);
    return {
      field: col.field,
      type: col.type,
      ...(col.label !== undefined ? { label: col.label } : {}),
      ...(col.description !== undefined ? { description: col.description } : {}),
      nullable: col.nullable ?? !col.constraints?.required,
      readonly: col.readonly ?? false,
      ...(col.enumValues ? { enumValues: [...col.enumValues] } : {}),
      ...(col.constraints ? { constraints: { ...col.constraints } } : {}),
      sensitivity,
      ...(col.formatter ? { formatter: { ...col.formatter } } : {}),
      aliases: col.aliases ? [...col.aliases] : [],
      ...(col.defaultValue !== undefined ? { defaultValue: cloneValue(col.defaultValue) } : {}),
    };
  });

  return {
    version,
    primaryKey: [...primaryKey],
    unknownFieldPolicy,
    columns,
    aliases,
    piiFields,
    restrictedFields,
  };
}

/** Emit a JSON Schema Draft 2020-12 compatible object for tooling & WebMCP. */
export function buildJsonSchema(
  orderedColumns: readonly ColumnSchema[],
  unknownFieldPolicy: UnknownFieldPolicy
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const col of orderedColumns) {
    const prop: Record<string, unknown> = {};
    if (col.description) prop.description = col.description;
    switch (col.type) {
      case 'string':
        prop.type = col.nullable ? ['string', 'null'] : 'string';
        if (col.constraints?.minLength !== undefined) prop.minLength = col.constraints.minLength;
        if (col.constraints?.maxLength !== undefined) prop.maxLength = col.constraints.maxLength;
        if (col.constraints?.pattern !== undefined) prop.pattern = col.constraints.pattern;
        break;
      case 'number':
        prop.type = col.constraints?.integer
          ? col.nullable ? ['integer', 'null'] : 'integer'
          : col.nullable ? ['number', 'null'] : 'number';
        if (col.constraints?.min !== undefined) prop.minimum = col.constraints.min;
        if (col.constraints?.max !== undefined) prop.maximum = col.constraints.max;
        break;
      case 'boolean':
        prop.type = col.nullable ? ['boolean', 'null'] : 'boolean';
        break;
      case 'date':
        prop.type = col.nullable ? ['string', 'null'] : 'string';
        prop.format = 'date-time';
        break;
      case 'enum':
        prop.enum = col.enumValues ? [...col.enumValues] : [];
        break;
      case 'json':
        break;
    }
    properties[col.field] = prop;
    if (col.constraints?.required) required.push(col.field);
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: unknownFieldPolicy !== 'hide',
  };
}
