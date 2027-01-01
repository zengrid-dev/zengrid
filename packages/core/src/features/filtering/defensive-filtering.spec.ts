import { SQLFilterAdapter } from './adapters/sql-adapter';
import { GraphQLFilterAdapter } from './adapters/graphql-adapter';
import { RESTFilterAdapter } from './adapters/rest-adapter';
import { FilterCompiler } from './filter-compiler';
import { FilterQueryParser } from './filter-query-parser';
import type { FieldFilterState } from './types';

describe('Defensive filtering checks', () => {
  describe('SQLFilterAdapter', () => {
    it('validates identifiers by default and rejects unsafe names', () => {
      const adapter = new SQLFilterAdapter();
      const state: FieldFilterState = {
        activeFields: ['bad field'],
        timestamp: 0,
        root: {
          logic: 'AND',
          conditions: [{ field: 'age; DROP TABLE users', operator: 'gt', value: 18 }],
        },
      };

      expect(() => adapter.transform(state)).toThrow(/identifier/i);
    });

    it('escapes embedded identifier quotes when quoteIdentifiers is true', () => {
      const adapter = new SQLFilterAdapter({
        quoteIdentifiers: true,
        identifierQuote: '"',
      });
      const state: FieldFilterState = {
        activeFields: ['a"b'],
        timestamp: 0,
        root: {
          logic: 'AND',
          conditions: [{ field: 'a"b', operator: 'eq', value: 1 }],
        },
      };

      expect(adapter.transform(state).whereClause).toBe('"a""b" = ?');

      const bracketAdapter = new SQLFilterAdapter({
        quoteIdentifiers: true,
        identifierQuote: '[',
      });
      const bracketState: FieldFilterState = {
        activeFields: ['a]b'],
        timestamp: 0,
        root: {
          logic: 'AND',
          conditions: [{ field: 'a]b', operator: 'eq', value: 1 }],
        },
      };
      expect(bracketAdapter.transform(bracketState).whereClause).toBe('[a]]b] = ?');
    });

    it('supports root group with empty conditions and nested groups', () => {
      const adapter = new SQLFilterAdapter();
      const state: FieldFilterState = {
        activeFields: ['status', 'role'],
        timestamp: 0,
        root: {
          logic: 'OR',
          conditions: [],
          groups: [
            { logic: 'AND', conditions: [{ field: 'status', operator: 'eq', value: 'active' }] },
            { logic: 'AND', conditions: [{ field: 'role', operator: 'eq', value: 'admin' }] },
          ],
        },
      };

      const result = adapter.transform(state);
      expect(result.whereClause).toBe('(status = ?) OR (role = ?)');
      expect(result.positionalParams).toEqual(['active', 'admin']);
    });
  });

  describe('GraphQLFilterAdapter', () => {
    it('supports root group with empty conditions and nested groups', () => {
      const adapter = new GraphQLFilterAdapter({ style: 'prisma', useVariables: false });
      const state: FieldFilterState = {
        activeFields: ['status', 'role'],
        timestamp: 0,
        root: {
          logic: 'OR',
          conditions: [],
          groups: [
            { logic: 'AND', conditions: [{ field: 'status', operator: 'eq', value: 'active' }] },
            { logic: 'AND', conditions: [{ field: 'role', operator: 'eq', value: 'admin' }] },
          ],
        },
      };

      expect(adapter.transform(state).where).toEqual({
        OR: [{ status: { equals: 'active' } }, { role: { equals: 'admin' } }],
      });
    });

    it('preserves OR logic and multiple conditions on the same field', () => {
      const adapter = new GraphQLFilterAdapter({ style: 'prisma', useVariables: false });
      const state: FieldFilterState = {
        activeFields: ['age'],
        timestamp: 0,
        root: {
          logic: 'OR',
          conditions: [
            { field: 'age', operator: 'lt', value: 18 },
            { field: 'age', operator: 'gt', value: 65 },
          ],
        },
      };

      expect(adapter.transform(state).where).toEqual({
        OR: [{ age: { lt: 18 } }, { age: { gt: 65 } }],
      });
    });
  });

  describe('RESTFilterAdapter', () => {
    it('supports root group with empty conditions and nested groups', () => {
      const adapter = new RESTFilterAdapter({ style: 'flat' });
      const state: FieldFilterState = {
        activeFields: ['status'],
        timestamp: 0,
        root: {
          logic: 'AND',
          conditions: [],
          groups: [
            { logic: 'AND', conditions: [{ field: 'status', operator: 'eq', value: 'active' }] },
          ],
        },
      };

      const result = adapter.transform(state);
      expect(result.params).toEqual({ status_eq: 'active' });
      expect(result.queryString).toBe('?status_eq=active');
    });

    it('handles repeat arrayFormat without sentinel collision', () => {
      const adapter = new RESTFilterAdapter({
        style: 'flat',
        arrayFormat: 'repeat',
        encode: false,
      });
      const state: FieldFilterState = {
        activeFields: ['tag'],
        timestamp: 0,
        root: {
          logic: 'AND',
          conditions: [{ field: 'tag', operator: 'in', value: ['a|REPEAT|b', 'c'] }],
        },
      };

      const result = adapter.transform(state);
      expect(result.queryString).toBe('?tag_in=a|REPEAT|b&tag_in=c');
    });

    it('collects activeFields recursively in parse()', () => {
      const adapter = new RESTFilterAdapter({ style: 'flat' });
      const state: FieldFilterState = {
        activeFields: ['a', 'b'],
        timestamp: 0,
        root: {
          logic: 'AND',
          conditions: [],
          groups: [
            {
              logic: 'OR',
              conditions: [
                { field: 'a', operator: 'eq', value: 1 },
                { field: 'b', operator: 'eq', value: 2 },
              ],
            },
          ],
        },
      };

      const parsed = adapter.parse(adapter.transform(state));
      expect(parsed.activeFields.sort()).toEqual(['a', 'b']);
    });
  });

  describe('FilterCompiler regex safety', () => {
    it('compiles regex once and respects caseSensitive', () => {
      const compiler = new FilterCompiler();
      const ci = compiler.compile({ operator: 'regex', value: '^abc$' });
      const cs = compiler.compile({ operator: 'regex', value: '^abc$', caseSensitive: true });
      expect(ci('ABC')).toBe(true);
      expect(cs('ABC')).toBe(false);
      expect(cs('abc')).toBe(true);
    });

    it('rejects overly long or nested-quantifier regex patterns safely', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const compiler = new FilterCompiler();

      const tooLong = compiler.compile({ operator: 'regex', value: 'a'.repeat(300) });
      expect(tooLong('aaa')).toBe(false);

      const nested = compiler.compile({ operator: 'regex', value: '(a+)+$' });
      expect(nested('aaaa')).toBe(false);

      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe('FilterQueryParser edge cases', () => {
    it('does not replace digits inside identifiers in toPositionalQuery', () => {
      const parser = new FilterQueryParser();
      const expr = parser.parse({ sql: 'field2 = 42 AND col_1 >= :min', params: { min: 10 } });
      expect(expr.boundSql).toBe('field2 = ? AND col_1 >= ?');
      expect(expr.params).toEqual([42, 10]);
    });

    it('throws on unterminated empty string literal', () => {
      const parser = new FilterQueryParser();
      expect(() => parser.parse({ sql: "name = '" })).toThrow(/Unterminated string literal/i);
    });
  });
});
