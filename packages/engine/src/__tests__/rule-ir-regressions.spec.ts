import {
  assertRuleExpr,
  compileSafePattern,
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

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function evalLoweredSql(sql: string, params: readonly unknown[], row: Record<string, unknown>): boolean {
  if (sql === '1 = 1') return true;
  if (sql === '(1 = 0)') return false;
  const trimmed = sql.trim();
  const jsExpr = trimmed
    .replace(/"([A-Za-z_][A-Za-z0-9_]*)" IS NULL/g, (_, f) => `(row["${f}"] == null)`)
    .replace(/"([A-Za-z_][A-Za-z0-9_]*)" IS NOT NULL/g, (_, f) => `(row["${f}"] != null)`)
    .replace(/"([A-Za-z_][A-Za-z0-9_]*)" IN \(([^)]*)\)/g, (_, f, list: string) => {
      const idxs = list.split(',').map((s) => Number(s.trim().slice(1)) - 1);
      return `(${JSON.stringify(idxs)}.some((i) => row["${f}"] === params[i]))`;
    })
    .replace(/"([A-Za-z_][A-Za-z0-9_]*)" = \$(\d+)/g, (_, f, i) => `(row["${f}"] === params[${Number(i) - 1}])`)
    .replace(/"([A-Za-z_][A-Za-z0-9_]*)" <> \$(\d+)/g, (_, f, i) => `(row["${f}"] !== params[${Number(i) - 1}])`)
    .replace(/\bAND\b/g, '&&')
    .replace(/\bOR\b/g, '||')
    .replace(/\bNOT\b/g, '!');
  // eslint-disable-next-line no-new-func
  return Boolean(new Function('row', 'params', `return (${jsExpr});`)(row, params));
}

describe('RuleIR hardening regressions', () => {
  describe('lowerToSql soundness, placeholders, null, and case-insensitive', () => {
    it('does not drop unsupported OR or NOT branches silently', () => {
      const orExpr: RuleExpr = {
        op: 'or',
        args: [
          { op: 'eq', left: { op: 'field', name: 'dept' }, right: { op: 'literal', value: 'eng' } },
          { op: 'regex', value: { op: 'field', name: 'code' }, pattern: '^A' },
        ],
      };
      const orRes = lowerToSql(orExpr);
      expect(orRes.sql).toBe('1 = 1');
      expect(orRes.params).toEqual([]);
      expect(orRes.requiresResidual).toBe(true);
      expect(orRes.residual).toEqual(orExpr);
      expect(orRes.limitations.length).toBeGreaterThan(0);

      const notAndExpr: RuleExpr = {
        op: 'not',
        arg: {
          op: 'and',
          args: [
            { op: 'eq', left: { op: 'field', name: 'dept' }, right: { op: 'literal', value: 'eng' } },
            { op: 'regex', value: { op: 'field', name: 'code' }, pattern: '^A' },
          ],
        },
      };
      const notRes = lowerToSql(notAndExpr);
      expect(notRes.sql).toBe('1 = 1');
      expect(notRes.params).toEqual([]);
      expect(notRes.requiresResidual).toBe(true);
      expect(notRes.residual).toEqual(notAndExpr);
    });

    it('never leaks discarded placeholders when a sibling branch fails', () => {
      const expr: RuleExpr = {
        op: 'and',
        args: [
          { op: 'gt', left: { op: 'literal', value: 1 }, right: { op: 'regex', value: { op: 'field', name: 'code' }, pattern: '^A' } },
          { op: 'between', value: { op: 'field', name: 'age' }, min: { op: 'literal', value: 10 }, max: { op: 'abs', arg: { op: 'field', name: 'limit' } } },
          { op: 'eq', left: { op: 'field', name: 'dept' }, right: { op: 'literal', value: 'eng' } },
        ],
      };
      const res = lowerToSql(expr);
      expect(res.sql).toBe('("dept" = $1)');
      expect(res.params).toEqual(['eng']);
      expect(res.requiresResidual).toBe(true);
    });

    it('handles null comparisons and null in IN lists with SQL IS NULL semantics', () => {
      expect(lowerToSql({ op: 'eq', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: null } }).sql).toBe('("a" IS NULL)');
      expect(lowerToSql({ op: 'neq', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: null } }).sql).toBe('("a" IS NOT NULL)');

      const inWithNull = lowerToSql({ op: 'in', value: { op: 'field', name: 'a' }, list: [1, null, 2] });
      expect(inWithNull.sql).toBe('(("a" IN ($1, $2)) OR ("a" IS NULL))');
      expect(inWithNull.params).toEqual([1, 2]);
      expect(inWithNull.requiresResidual).toBe(false);

      const onlyNull = lowerToSql({ op: 'in', value: { op: 'field', name: 'a' }, list: [null] });
      expect(onlyNull.sql).toBe('("a" IS NULL)');
      expect(onlyNull.params).toEqual([]);
    });

    it('uses portable LOWER() LIKE LOWER() for case-insensitive matching by default', () => {
      const expr: RuleExpr = {
        op: 'contains',
        value: { op: 'field', name: 'name' },
        search: { op: 'literal', value: 'Al%_i' },
      };
      const std = lowerToSql(expr);
      expect(std.sql).toBe('(LOWER("name") LIKE LOWER($1) ESCAPE \'\\\')');
      expect(std.params).toEqual(['%Al\\%\\_i%']);

      const pg = lowerToSql(expr, { dialect: 'postgres' });
      expect(pg.sql).toBe('("name" ILIKE $1 ESCAPE \'\\\')');
    });

    it('satisfies soundness property (zero false negatives) across seeded random ASTs', () => {
      const rng = mulberry32(1337);
      const fields = ['a', 'b', 'c'];
      const values: (string | number | boolean | null)[] = ['x', 'y', 1, 2, null];

      const genExpr = (depth: number): RuleExpr => {
        const pick = rng();
        if (depth >= 2 || pick < 0.45) {
          const f = fields[Math.floor(rng() * fields.length)];
          const v = values[Math.floor(rng() * values.length)];
          if (pick < 0.15) return { op: 'regex', value: { op: 'field', name: f }, pattern: '^x$' };
          if (pick < 0.3) return { op: 'eq', left: { op: 'field', name: f }, right: { op: 'literal', value: v } };
          if (pick < 0.4) return { op: 'neq', left: { op: 'field', name: f }, right: { op: 'literal', value: v } };
          return { op: 'in', value: { op: 'field', name: f }, list: [v, 'y'] };
        }
        if (pick < 0.65) return { op: 'not', arg: genExpr(depth + 1) };
        const op = pick < 0.82 ? 'and' : 'or';
        return { op, args: [genExpr(depth + 1), genExpr(depth + 1)] };
      };

      const rows: Record<string, unknown>[] = [];
      for (const a of ['x', 'y', 1, null]) {
        for (const b of ['x', 2, null]) {
          rows.push({ a, b, c: rng() < 0.5 ? 'x' : null });
        }
      }

      for (let i = 0; i < 80; i++) {
        const expr = genExpr(0);
        const lowered = lowerToSql(expr);
        // Every $N placeholder matches params length.
        const maxRef = Math.max(0, ...Array.from(lowered.sql.matchAll(/\$(\d+)/g)).map((m) => Number(m[1])));
        expect(maxRef).toBe(lowered.params.length);

        for (const row of rows) {
          const exact = evaluateFilterAst(expr, row);
          const prefilter = evalLoweredSql(lowered.sql, lowered.params, row);
          if (exact) {
            expect(prefilter).toBe(true);
          }
          if (!lowered.requiresResidual) {
            expect(prefilter).toBe(exact);
          }
        }
      }
    });
  });

  describe('lowerToGraphQL & lowerToRest safety', () => {
    it('falls back safely for lossy OR/NOT in GraphQL and handles null', () => {
      const orExpr: RuleExpr = {
        op: 'or',
        args: [
          { op: 'eq', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 1 } },
          { op: 'regex', value: { op: 'field', name: 'b' }, pattern: '^x' },
        ],
      };
      const orGql = lowerToGraphQL(orExpr);
      expect(orGql.filter).toEqual({});
      expect(orGql.requiresResidual).toBe(true);
      expect(orGql.residual).toEqual(orExpr);

      const notGql = lowerToGraphQL({
        op: 'not',
        arg: {
          op: 'and',
          args: [
            { op: 'eq', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: 1 } },
            { op: 'regex', value: { op: 'field', name: 'b' }, pattern: '^x' },
          ],
        },
      });
      expect(notGql.filter).toEqual({});
      expect(notGql.requiresResidual).toBe(true);

      const nullEq = lowerToGraphQL({ op: 'eq', left: { op: 'field', name: 'a' }, right: { op: 'literal', value: null } });
      expect(nullEq.filter).toEqual({ a: { isNull: true } });
      expect(nullEq.requiresResidual).toBe(false);
    });

    it('detects repeated REST keys and handles null distinctly from "null"', () => {
      const repeated: RuleExpr = {
        op: 'and',
        args: [
          { op: 'gt', left: { op: 'field', name: 'age' }, right: { op: 'literal', value: 18 } },
          { op: 'gt', left: { op: 'field', name: 'age' }, right: { op: 'literal', value: 21 } },
        ],
      };
      const rest = lowerToRest(repeated);
      expect(rest.query).toEqual({ 'filter[age][gt]': '18' });
      expect(rest.requiresResidual).toBe(true);
      expect(rest.residual).toEqual(repeated);
      expect(rest.limitations.length).toBeGreaterThan(0);

      const nullEq = lowerToRest({ op: 'eq', left: { op: 'field', name: 'name' }, right: { op: 'literal', value: null } });
      expect(nullEq.query).toEqual({ 'filter[name][isNull]': 'true' });
      expect(nullEq.requiresResidual).toBe(false);

      const nullNeq = lowerToRest({ op: 'neq', left: { op: 'field', name: 'name' }, right: { op: 'literal', value: null } });
      expect(nullNeq.query).toEqual({ 'filter[name][isNotNull]': 'true' });
      expect(nullNeq.requiresResidual).toBe(false);
    });
  });

  describe('RuleIR validation & pure-data enforcement', () => {
    it('rejects non-finite numbers, malformed in.list, inherited objects, and accessors', () => {
      expect(() => assertRuleExpr({ op: 'literal', value: Number.NaN })).toThrow();
      expect(() => assertRuleExpr({ op: 'literal', value: Number.POSITIVE_INFINITY })).toThrow();
      expect(() => assertRuleExpr({ op: 'in', value: { op: 'field', name: 'x' }, list: [Number.NaN] })).toThrow();
      expect(() => assertRuleExpr({ op: 'in', value: { op: 'field', name: 'x' }, list: [{ bad: true }] })).toThrow();

      const inherited = Object.create({ op: 'literal', value: 1 });
      expect(() => assertRuleExpr(inherited)).toThrow();

      const withGetter = {};
      Object.defineProperty(withGetter, 'op', { enumerable: true, get: () => 'literal' });
      expect(() => assertRuleExpr(withGetter)).toThrow();

      const hiddenProto = { op: 'literal', value: 1 };
      Object.defineProperty(hiddenProto, 'constructor', { enumerable: false, value: 1 });
      expect(() => assertRuleExpr(hiddenProto)).toThrow();
    });

    it('rejects invalid transform targetField, round decimals, caseSensitive, and unsafe regex/flags', () => {
      const badTransform = {
        id: 't1',
        name: 'bad',
        kind: 'transform',
        targetField: '',
        expr: { op: 'literal', value: 1 },
      };
      expect(() => serializeRuleIR(badTransform as RuleIR)).toThrow();
      expect(() => assertRuleExpr({ op: 'round', value: { op: 'literal', value: 1.5 }, decimals: Number.NaN })).toThrow();
      expect(() => assertRuleExpr({ op: 'round', value: { op: 'literal', value: 1.5 }, decimals: -1 })).toThrow();
      expect(() => assertRuleExpr({ op: 'contains', value: { op: 'field', name: 'a' }, search: { op: 'literal', value: 'b' }, caseSensitive: 'yes' })).toThrow();
      expect(() => assertRuleExpr({ op: 'regex', value: { op: 'field', name: 'a' }, pattern: '(a+)+' })).toThrow();
      expect(() => assertRuleExpr({ op: 'regex', value: { op: 'field', name: 'a' }, pattern: '(a{2,}){2,}' })).toThrow();
      expect(() => assertRuleExpr({ op: 'regex', value: { op: 'field', name: 'a' }, pattern: '^a$', flags: 'g' })).toThrow();
      expect(() => assertRuleExpr({ op: 'regex', value: { op: 'field', name: 'a' }, pattern: '^a$', flags: 'ii' })).toThrow();
      expect(() => parseRuleIR('{"id":"v1","name":"v","kind":"validation","condition":{"op":"literal","value":true,"extra":1},"message":"m","severity":"error"}')).toThrow();
    });

    it('compiles safe regex once and respects flags in evaluateRuleExpr', () => {
      const r1 = compileSafePattern('^abc$', 'i');
      const r2 = compileSafePattern('^abc$', 'i');
      expect(r1).toBeInstanceOf(RegExp);
      expect(r1).toBe(r2);
      expect(compileSafePattern('^abc$', 'g')).toBeNull();

      const expr: RuleExpr = { op: 'regex', value: { op: 'field', name: 's' }, pattern: '^abc$', flags: 'i' };
      expect(evaluateRuleExpr(expr, { s: 'ABC' })).toBe(true);
      expect(evaluateRuleExpr({ op: 'regex', value: { op: 'field', name: 's' }, pattern: '^abc$' }, { s: 'ABC' })).toBe(false);
    });
  });
});
