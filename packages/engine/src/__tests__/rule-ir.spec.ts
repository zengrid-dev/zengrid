import {
  evaluateFilterAst,
  evaluateRuleExpr,
  lowerToGraphQL,
  lowerToRest,
  lowerToSql,
  parseRuleIR,
  serializeRuleIR,
  type RuleExpr,
  type RuleIR,
} from '../index';

describe('RuleIR', () => {
  it('evaluates predicates, transforms, and lazy if without eval', () => {
    const safeDiv: RuleExpr = {
      op: 'if',
      condition: { op: 'eq', left: { op: 'field', name: 'denom' }, right: { op: 'literal', value: 0 } },
      then: { op: 'literal', value: 0 },
      else: { op: 'div', left: { op: 'field', name: 'num' }, right: { op: 'field', name: 'denom' } },
    };
    expect(evaluateRuleExpr(safeDiv, { num: 10, denom: 0 })).toBe(0);
    expect(evaluateRuleExpr(safeDiv, { num: 10, denom: 2 })).toBe(5);

    const ast: RuleExpr = {
      op: 'and',
      args: [
        { op: 'gte', left: { op: 'field', name: 'salary' }, right: { op: 'literal', value: 100 } },
        { op: 'contains', value: { op: 'field', name: 'name' }, search: { op: 'literal', value: 'ali' } },
      ],
    };
    expect(evaluateFilterAst(ast, { salary: 120, name: 'Alice' })).toBe(true);
    expect(evaluateFilterAst(ast, { salary: 80, name: 'Alice' })).toBe(false);
  });

  it('serializes/parses strictly and blocks prototype pollution or unknown ops', () => {
    const rule: RuleIR = {
      id: 'r1',
      name: 'Normalize name',
      kind: 'transform',
      targetField: 'name',
      expr: { op: 'trim', arg: { op: 'upper', arg: { op: 'field', name: 'name' } } },
    };
    const json = serializeRuleIR(rule);
    expect(parseRuleIR(json)).toEqual(rule);
    expect(() => parseRuleIR('{"id":"x","name":"x","kind":"validation","condition":{"op":"eval"},"message":"m","severity":"error"}')).toThrow();
    expect(() => parseRuleIR('{"id":"x","name":"x","kind":"validation","condition":{"op":"field","name":"__proto__"},"message":"m","severity":"error"}')).toThrow();
  });

  it('lowers to SQL, GraphQL, and REST with visible limitations', () => {
    const expr: RuleExpr = {
      op: 'and',
      args: [
        { op: 'eq', left: { op: 'field', name: 'dept' }, right: { op: 'literal', value: 'eng' } },
        { op: 'gt', left: { op: 'field', name: 'salary' }, right: { op: 'literal', value: 100000 } },
        { op: 'regex', value: { op: 'field', name: 'code' }, pattern: '^A' },
      ],
    };

    const sql = lowerToSql(expr, { allowedFields: new Set(['dept', 'salary', 'code']) });
    expect(sql.sql).toBe('(("dept" = $1) AND ("salary" > $2))');
    expect(sql.params).toEqual(['eng', 100000]);
    expect(sql.limitations.some((l) => l.includes('regex'))).toBe(true);

    expect(() =>
      lowerToSql({ op: 'eq', left: { op: 'field', name: 'salary; DROP TABLE x' }, right: { op: 'literal', value: 1 } })
    ).toThrow(TypeError);

    const gql = lowerToGraphQL(expr);
    expect(gql.filter).toEqual({ AND: [{ dept: { eq: 'eng' } }, { salary: { gt: 100000 } }] });
    expect(gql.limitations.length).toBeGreaterThan(0);

    const rest = lowerToRest(expr);
    expect(rest.query).toEqual({ 'filter[dept]': 'eng', 'filter[salary][gt]': '100000' });
    expect(rest.limitations.length).toBeGreaterThan(0);
  });
});
