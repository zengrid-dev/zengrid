import {
  PatchOverlay,
  SchemaRegistry,
  SparseDataPlane,
  ZenGridEngine,
  assertRuleExpr,
  assertRuleIR,
  detectVersionConflicts,
  evaluateFilterAst,
  evaluateRuleExpr,
  lowerToGraphQL,
  lowerToRest,
  lowerToSql,
  parseRuleIR,
  serializeRuleIR,
  validateColumnValue,
} from '../index';

describe('Step 3 public API edge-case coverage: RuleIR, adapters, schema, store & overlay', () => {
  it('evaluates full RuleIR arithmetic, string, logic, regex, and lazy-branch operators', () => {
    const row = { a: 10, b: 3, name: '  Alice  ', note: null as string | null, code: 'SKU-42' };

    expect(evaluateRuleExpr({ op: 'add', left: { op: 'field', name: 'a' }, right: { op: 'field', name: 'b' } }, row)).toBe(13);
    expect(evaluateRuleExpr({ op: 'sub', left: { op: 'field', name: 'a' }, right: { op: 'field', name: 'b' } }, row)).toBe(7);
    expect(evaluateRuleExpr({ op: 'mul', left: { op: 'field', name: 'a' }, right: { op: 'field', name: 'b' } }, row)).toBe(30);
    expect(evaluateRuleExpr({ op: 'div', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 0 } }, row)).toBeNull();
    expect(evaluateRuleExpr({ op: 'div', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 4 } }, row)).toBe(2.5);
    expect(evaluateRuleExpr({ op: 'add', left: { op: 'field', name: 'note' }, right: { op: 'literal', value: 1 } }, row)).toBeNull();

    expect(evaluateRuleExpr({ op: 'neg', arg: { op: 'field', name: 'b' } }, row)).toBe(-3);
    expect(evaluateRuleExpr({ op: 'neg', arg: { op: 'field', name: 'note' } }, row)).toBeNull();
    expect(evaluateRuleExpr({ op: 'abs', arg: { op: 'literal', value: -7 } }, row)).toBe(7);
    expect(evaluateRuleExpr({ op: 'abs', arg: { op: 'field', name: 'note' } }, row)).toBeNull();
    expect(evaluateRuleExpr({ op: 'round', value: { op: 'literal', value: 3.14159 }, decimals: 2 }, row)).toBe(3.14);
    expect(evaluateRuleExpr({ op: 'round', value: { op: 'field', name: 'note' } }, row)).toBeNull();

    expect(evaluateRuleExpr({ op: 'min', args: [{ op: 'field', name: 'note' }, { op: 'literal', value: 5 }, { op: 'literal', value: 2 }] }, row)).toBe(2);
    expect(evaluateRuleExpr({ op: 'max', args: [{ op: 'literal', value: 5 }, { op: 'literal', value: 9 }] }, row)).toBe(9);
    expect(evaluateRuleExpr({ op: 'min', args: [{ op: 'field', name: 'note' }] }, row)).toBeNull();

    expect(evaluateRuleExpr({ op: 'coalesce', args: [{ op: 'field', name: 'note' }, { op: 'literal', value: 'fallback' }] }, row)).toBe('fallback');
    expect(evaluateRuleExpr({ op: 'coalesce', args: [{ op: 'field', name: 'note' }] }, row)).toBeNull();

    expect(evaluateRuleExpr({ op: 'concat', args: [{ op: 'trim', arg: { op: 'field', name: 'name' } }, { op: 'literal', value: ':' }, { op: 'field', name: 'note' }] }, row)).toBe('Alice:');
    expect(evaluateRuleExpr({ op: 'upper', arg: { op: 'trim', arg: { op: 'field', name: 'name' } } }, row)).toBe('ALICE');
    expect(evaluateRuleExpr({ op: 'lower', arg: { op: 'trim', arg: { op: 'field', name: 'name' } } }, row)).toBe('alice');
    expect(evaluateRuleExpr({ op: 'upper', arg: { op: 'field', name: 'note' } }, row)).toBeNull();

    expect(evaluateRuleExpr({ op: 'isNull', arg: { op: 'field', name: 'note' } }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'isNotNull', arg: { op: 'field', name: 'name' } }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'in', value: { op: 'field', name: 'b' }, list: [1, 3, 5] }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'between', value: { op: 'field', name: 'b' }, min: { op: 'literal', value: 1 }, max: { op: 'literal', value: 5 } }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'contains', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'lic' }, caseSensitive: false }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'contains', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'ALICE' }, caseSensitive: true }, row)).toBe(false);
    expect(evaluateRuleExpr({ op: 'startsWith', value: { op: 'field', name: 'code' }, search: { op: 'literal', value: 'SKU' } }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'endsWith', value: { op: 'field', name: 'code' }, search: { op: 'literal', value: '42' } }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'contains', value: { op: 'field', name: 'note' }, search: { op: 'literal', value: 'x' } }, row)).toBe(false);
    expect(evaluateRuleExpr({ op: 'regex', value: { op: 'field', name: 'code' }, pattern: '^SKU-\\d+$' }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'regex', value: { op: 'field', name: 'note' }, pattern: '^SKU-\\d+$' }, row)).toBe(false);

    expect(
      evaluateRuleExpr(
        {
          op: 'if',
          condition: { op: 'gt', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 5 } },
          then: { op: 'literal', value: 'high' },
          else: { op: 'literal', value: 'low' },
        },
        row
      )
    ).toBe('high');
    expect(
      evaluateRuleExpr(
        {
          op: 'if',
          condition: { op: 'lt', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 5 } },
          then: { op: 'literal', value: 'low' },
          else: { op: 'literal', value: 'high' },
        },
        row
      )
    ).toBe('high');

    expect(evaluateRuleExpr({ op: 'lte', left: { op: 'field', name: 'b' }, right: { op: 'literal', value: 3 } }, row)).toBe(true);
    expect(evaluateRuleExpr({ op: 'neq', left: { op: 'field', name: 'a' }, right: { op: 'field', name: 'b' } }, row)).toBe(true);
    expect(evaluateFilterAst({ op: 'and', args: [{ op: 'lt', left: { op: 'field', name: 'b' }, right: { op: 'literal', value: 4 } }, { op: 'gte', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 10 } }] }, row)).toBe(true);
    expect(evaluateFilterAst({ op: 'or', args: [{ op: 'eq', left: { op: 'field', name: 'b' }, right: { op: 'literal', value: 99 } }, { op: 'eq', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 10 } }] }, row)).toBe(true);
    expect(evaluateFilterAst({ op: 'not', arg: { op: 'literal', value: false } }, row)).toBe(true);
    expect(() => evaluateRuleExpr({ op: 'field', name: '__proto__' }, row)).toThrow();
  });

  it('validates and round-trips RuleIR serialization including error paths', () => {
    const transform = {
      id: 't1',
      name: 'discount',
      kind: 'transform' as const,
      targetField: 'price',
      expr: { op: 'round' as const, value: { op: 'mul' as const, left: { op: 'field' as const, name: 'price' }, right: { op: 'literal' as const, value: 0.9 } }, decimals: 2 },
      when: { op: 'gt' as const, left: { op: 'field' as const, name: 'price' }, right: { op: 'literal' as const, value: 10 } },
    };
    expect(parseRuleIR(serializeRuleIR(transform))).toEqual(transform);

    const validation = {
      id: 'v-ok',
      name: 'non-empty',
      kind: 'validation' as const,
      field: 'name',
      condition: { op: 'isNotNull' as const, arg: { op: 'field' as const, name: 'name' } },
      message: 'Name is required',
      severity: 'warning' as const,
    };
    expect(parseRuleIR(serializeRuleIR(validation))).toEqual(validation);

    expect(() => assertRuleExpr({ op: 'round', value: { op: 'literal', value: 1 }, decimals: 99 })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'if', condition: { op: 'literal', value: true }, then: { op: 'literal', value: 1 } })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'unknown' })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'literal', value: {} })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'field', name: '' })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'field', name: 'prototype' })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'and', args: 'not-array' })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'in', value: { op: 'field', name: 'a' }, list: [{}] })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'regex', value: { op: 'field', name: 'a' }, pattern: 123 })).toThrow(TypeError);
    expect(() => assertRuleExpr({ op: 'contains', value: { op: 'field', name: 'a' }, search: { op: 'literal', value: 'x' }, caseSensitive: 'yes' })).toThrow(TypeError);
    expect(() => assertRuleIR({ id: '', name: 'x', kind: 'validation' })).toThrow(TypeError);
    expect(() => assertRuleIR({ id: 'v1', name: 'x', kind: 'validation', field: '__proto__', condition: { op: 'literal', value: true }, message: 'm', severity: 'error' })).toThrow(TypeError);
    expect(() => assertRuleIR({ id: 'v2', name: 'x', kind: 'validation', condition: { op: 'literal', value: true }, message: 'm', severity: 'info' })).toThrow(TypeError);
    expect(() => assertRuleIR({ id: 't2', name: 'x', kind: 'transform', targetField: 'constructor', expr: { op: 'literal', value: 1 } })).toThrow(TypeError);
    expect(() => assertRuleIR({ id: 'u1', name: 'x', kind: 'unknown' })).toThrow(TypeError);
  });

  it('lowers complex RuleIR filters to SQL, GraphQL, and REST with residual reporting', () => {
    const sql = lowerToSql({
      op: 'and',
      args: [
        { op: 'eq', left: { op: 'field', name: 'status' }, right: { op: 'literal', value: 'open' } },
        { op: 'neq', left: { op: 'field', name: 'kind' }, right: { op: 'literal', value: 'spam' } },
        { op: 'isNotNull', arg: { op: 'field', name: 'owner' } },
        { op: 'isNull', arg: { op: 'field', name: 'deletedAt' } },
        { op: 'in', value: { op: 'field', name: 'tier' }, list: ['a', 'b'] },
        { op: 'between', value: { op: 'field', name: 'score' }, min: { op: 'literal', value: 1 }, max: { op: 'literal', value: 10 } },
        { op: 'contains', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'foo' } },
        { op: 'startsWith', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'a' } },
        { op: 'endsWith', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'z' } },
      ],
    });
    expect(sql.sql.length).toBeGreaterThan(0);
    expect(sql.params.length).toBeGreaterThan(0);

    const gql = lowerToGraphQL({
      op: 'and',
      args: [
        { op: 'eq', left: { op: 'field', name: 'status' }, right: { op: 'literal', value: 'open' } },
        { op: 'neq', left: { op: 'field', name: 'kind' }, right: { op: 'literal', value: 'spam' } },
        { op: 'gt', left: { op: 'field', name: 'score' }, right: { op: 'literal', value: 5 } },
        { op: 'gte', left: { op: 'field', name: 'age' }, right: { op: 'literal', value: 18 } },
        { op: 'lt', left: { op: 'field', name: 'rank' }, right: { op: 'literal', value: 10 } },
        { op: 'lte', left: { op: 'field', name: 'cost' }, right: { op: 'literal', value: 50 } },
        { op: 'in', value: { op: 'field', name: 'tier' }, list: ['a', 'b'] },
        { op: 'isNull', arg: { op: 'field', name: 'deletedAt' } },
        { op: 'isNotNull', arg: { op: 'field', name: 'owner' } },
        { op: 'contains', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'foo' } },
        { op: 'startsWith', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'a' } },
        { op: 'endsWith', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'z' } },
      ],
    });
    expect(Object.keys(gql.filter).length).toBeGreaterThan(0);

    const rest = lowerToRest({
      op: 'and',
      args: [
        { op: 'eq', left: { op: 'field', name: 'status' }, right: { op: 'literal', value: 'open' } },
        { op: 'neq', left: { op: 'field', name: 'kind' }, right: { op: 'literal', value: 'spam' } },
        { op: 'gt', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 1 } },
        { op: 'gte', left: { op: 'field', name: 'score' }, right: { op: 'literal', value: 5 } },
        { op: 'lt', left: { op: 'field', name: 'b' }, right: { op: 'literal', value: 20 } },
        { op: 'lte', left: { op: 'field', name: 'c' }, right: { op: 'literal', value: 10 } },
        { op: 'in', value: { op: 'field', name: 'tier' }, list: ['x', 'y'] },
        { op: 'isNull', arg: { op: 'field', name: 'deletedAt' } },
        { op: 'isNotNull', arg: { op: 'field', name: 'owner' } },
        { op: 'contains', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'foo' } },
      ],
    });
    expect(rest.query['filter[status]']).toBe('open');

    const orFilter = {
      op: 'or' as const,
      args: [
        { op: 'eq' as const, left: { op: 'field' as const, name: 'a' }, right: { op: 'literal' as const, value: 1 } },
        { op: 'eq' as const, left: { op: 'field' as const, name: 'b' }, right: { op: 'literal' as const, value: 2 } },
      ],
    };
    expect(lowerToGraphQL(orFilter).requiresResidual).toBe(false);
    expect(lowerToGraphQL(orFilter).filter).toEqual({ OR: [{ a: { eq: 1 } }, { b: { eq: 2 } }] });
    expect(lowerToRest(orFilter).requiresResidual).toBe(true);
  });

  it('validates schema registry aliases, constraints, unknown fields, and store/overlay/dataPlane helpers', () => {
    const schema = new SchemaRegistry({
      primaryKey: 'id',
      unknownFieldPolicy: 'warn',
      columns: [
        { field: 'id', type: 'string', constraints: { required: true, minLength: 1, maxLength: 10 } },
        { field: 'email', type: 'string', aliases: ['mail'], constraints: { pattern: '^[^@]+@[^@]+$' }, sensitivity: 'pii' },
        { field: 'role', type: 'enum', enumValues: ['admin', 'user'] },
        { field: 'score', type: 'number', constraints: { min: 0, max: 100, integer: true } },
        { field: 'active', type: 'boolean' },
        { field: 'created', type: 'date' },
        { field: 'tags', type: 'json' },
      ],
    });

    expect(schema.resolveField('mail')?.canonicalField).toBe('email');
    expect(schema.validateRow({ id: '1', email: 'bad', role: 'guest', score: 150.5, extra: 1 }).length).toBeGreaterThanOrEqual(4);
    expect(validateColumnValue(schema.getColumn('active')!, 'not-bool', null).length).toBe(1);
    expect(validateColumnValue(schema.getColumn('score')!, Number.NaN, null).length).toBe(1);
    expect(validateColumnValue(schema.getColumn('created')!, 'not-a-date', null).length).toBe(1);
    expect(validateColumnValue(schema.getColumn('id')!, '12345678901', null).length).toBe(1);
    expect(schema.describeSchema().columns.length).toBe(7);

    // SparseDataPlane error & utility paths
    const dp = new SparseDataPlane<{ id: string; v: number }>({ pageSize: 4, maxPages: 2 });
    expect(() => dp.setRowCount(-1)).toThrow(RangeError);
    expect(() => dp.setPage(-1, [])).toThrow(RangeError);
    dp.setPage(0, [{ id: 'a', v: 1 }]);
    expect(dp.pinRow('a')).toBe(true);
    expect(dp.pinRow('missing')).toBe(false);
    expect(dp.getValue('a', '__proto__')).toBeUndefined();
    expect(dp.applyCellValue('missing', 'v', 2)).toBe(false);
    expect(dp.applyCellValue(dp.getRecord('a')!.key, '__proto__', 2)).toBe(false);
    dp.reloadPage(0, [{ id: 'a', v: 9 }]);
    expect(dp.getValue('a', 'v')).toBe(9);
    dp.clear();
    expect(dp.getStats().indexedRows).toBe(0);

    // PatchOverlay edge paths
    const overlay = new PatchOverlay();
    expect(() =>
      overlay.set({
        batchId: 'b1', rowId: 'a', rowKey: 's:a', field: '__proto__',
        baseValue: 1, proposedValue: 2, origin: 'human', actor: 'u', status: 'pending', timestamp: 1,
      })
    ).toThrow(TypeError);
    expect(overlay.setStatus('missing', 'v', 'accepted')).toBe(false);
    expect(overlay.clearCommitted()).toBe(0);

    const engine = new ZenGridEngine<{ id: string; price: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [
      { id: 'r1', price: 20, version: 1 },
      { id: 'r2', price: 5, version: 1 },
    ]);
    engine.registerRule({
      id: 'bump',
      name: 'bump high price',
      kind: 'transform',
      targetField: 'price',
      when: { op: 'gt', left: { op: 'field', name: 'price' }, right: { op: 'literal', value: 10 } },
      expr: { op: 'add', left: { op: 'field', name: 'price' }, right: { op: 'literal', value: 5 } },
    });

    const tf = engine.runTransformRules(['r1', 'r2'], { origin: 'rule', actor: 'engine' });
    expect(tf.staged).toBe(1);
    expect(engine.getEffectiveValue('r1', 'price')).toBe(25);
    expect(engine.acceptByConfidence(0.9)).toBe(0);

    // Store computed signals exercise branches
    expect(engine.store.isDirty.value).toBe(true);
    expect(engine.store.proposals.value.length).toBe(1);
    expect(engine.store.errors.value.length).toBe(0);
    expect(engine.store.conflicts.value.length).toBe(0);
    expect(engine.store.dirtyRowCount.value).toBe(1);
    expect(engine.store.rejectedCount.value).toBe(0);
    expect(engine.store.errorCount.value).toBe(0);
    expect(engine.store.conflictCount.value).toBe(0);
    expect(engine.store.committedCount.value).toBe(0);
    const unsubEffect = engine.store.effect(() => { void engine.store.revision.value; });
    unsubEffect();

    // Detect version conflict helper
    const conflicts = detectVersionConflicts(
      engine.changes,
      new Map([[engine.getRowKey('r1'), 9]]),
      new Map([[engine.getRowKey('r1'), { price: 99 }]])
    );
    expect(conflicts).toEqual(['r1']);
    expect(engine.changes.get('r1', 'price')?.conflict?.serverValue).toBe(99);
    engine.dispose();
    // Double dispose is safe
    engine.dispose();
  });
});
