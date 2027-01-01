import { SchemaRegistry, compileSafePattern } from '../index';

describe('SchemaRegistry', () => {
  const createSchema = (unknownFieldPolicy: 'preserve' | 'hide' | 'warn' = 'warn') =>
    new SchemaRegistry({
      version: '2.0',
      primaryKey: ['tenant', 'id'],
      unknownFieldPolicy,
      columns: [
        { field: 'tenant', type: 'string', constraints: { required: true, minLength: 2 } },
        { field: 'id', type: 'number', constraints: { required: true, integer: true, min: 1 } },
        { field: 'email', type: 'string', sensitivity: 'pii', constraints: { pattern: '^[^@\\s]+@[^@\\s]+$' } },
        { field: 'ssn', type: 'string', sensitivity: 'restricted', readonly: true },
        { field: 'salary', type: 'number', constraints: { min: 0, max: 1_000_000 }, aliases: ['base_pay'] },
        { field: 'status', type: 'enum', enumValues: ['active', 'inactive'] },
        { field: 'hiredAt', type: 'date', nullable: true },
        { field: 'active', type: 'boolean' },
      ],
    });

  it('produces pure JSON-serializable describeSchema() and toJsonSchema()', () => {
    const schema = createSchema();
    const desc = schema.describeSchema();
    expect(desc.version).toBe('2.0');
    expect(desc.primaryKey).toEqual(['tenant', 'id']);
    expect(desc.piiFields).toEqual(['email']);
    expect(desc.restrictedFields).toEqual(['ssn']);
    expect(desc.aliases).toEqual({ base_pay: 'salary' });
    expect(() => JSON.stringify(desc)).not.toThrow();

    const jsonSchema = schema.toJsonSchema();
    expect(jsonSchema.required).toEqual(['tenant', 'id']);
    expect((jsonSchema.properties as Record<string, unknown>).salary).toEqual({
      type: 'number',
      minimum: 0,
      maximum: 1_000_000,
    });
  });

  it('resolves aliases and applies unknownFieldPolicy (preserve/hide/warn)', () => {
    const warnSchema = createSchema('warn');
    const normalized = warnSchema.normalizeRow({ tenant: 'ac', id: 1, base_pay: 95000, extra: 'x' });
    expect(normalized.row).toEqual({ tenant: 'ac', id: 1, salary: 95000, extra: 'x' });
    expect(normalized.warnings).toContain('Unknown field "extra"');

    const hideSchema = createSchema('hide');
    expect(hideSchema.normalizeRow({ tenant: 'ac', id: 1, extra: 'x' }).row).toEqual({ tenant: 'ac', id: 1 });

    const preserveSchema = createSchema('preserve');
    const preserved = preserveSchema.normalizeRow({ tenant: 'ac', id: 1, extra: 'x' });
    expect(preserved.row).toEqual({ tenant: 'ac', id: 1, extra: 'x' });
    expect(preserved.warnings).toHaveLength(0);
  });

  it('validates types, constraints, enums, dates, and rejects forbidden keys', () => {
    const schema = createSchema();
    expect(schema.validateRow({ tenant: 'a', id: 1.5, salary: -5, status: 'bad', hiredAt: 'not-a-date', active: 'yes' })
      .map((i) => i.code)).toEqual(
      expect.arrayContaining(['MIN_LENGTH', 'INTEGER', 'MIN', 'ENUM', 'TYPE_DATE', 'TYPE_BOOLEAN'])
    );
    expect(schema.validateValue('email', 'user@example.com')).toEqual([]);
    expect(schema.validateValue('email', 'bad-email')[0].code).toBe('PATTERN');
    expect(schema.resolveField('__proto__').visible).toBe(false);
    expect(() => new SchemaRegistry({ primaryKey: 'id', columns: [{ field: 'constructor', type: 'string' }] })).toThrow();
  });

  it('redacts pii and restricted fields', () => {
    const schema = createSchema();
    const redacted = schema.redactRow({ tenant: 'ac', id: 1, email: 'a@b.com', ssn: '123-45-6789', salary: 50000 });
    expect(redacted).toEqual({ tenant: 'ac', id: 1, email: '[REDACTED]', ssn: '[REDACTED]', salary: 50000 });
  });

  it('rejects ReDoS-prone regexes with nested quantifiers or backreferences', () => {
    expect(compileSafePattern('(a+)+$')).toBeNull();
    expect(compileSafePattern('(a)\\1')).toBeNull();
    expect(compileSafePattern('^[a-z0-9-]+$')).toBeInstanceOf(RegExp);
  });
});
