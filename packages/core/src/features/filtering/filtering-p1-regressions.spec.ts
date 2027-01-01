import { SubstringFilter } from './substring-filter';
import { RangeFilterOptimizer } from './range-filter-optimizer';
import { FilterIndexManager } from './filter-index-manager';
import { SQLFilterAdapter } from './adapters/sql-adapter';
import { RESTFilterAdapter } from './adapters/rest-adapter';
import { FilterCompiler } from './filter-compiler';
import type { FieldFilterState } from './types';

describe('Filtering P0/P1 regressions', () => {
  describe('SubstringFilter separator boundary', () => {
    it('does not match across \\0 row boundaries in filterBySubstring, contains, or count', () => {
      const filter = new SubstringFilter();
      filter.indexColumn(0, ['alpha', 'beta', 'gamma']);

      expect(filter.filterBySubstring(0, 'alpha\0beta')).toEqual([]);
      expect(filter.contains(0, 'alpha\0beta')).toBe(false);
      expect(filter.count(0, 'alpha\0beta')).toBe(0);
      expect(filter.filterBySubstring(0, '\0')).toEqual([]);
      expect(filter.contains(0, '\0')).toBe(false);
      expect(filter.filterBySubstring(0, 'lph')).toEqual([0]);
      expect(filter.filterBySubstring(0, 'bet')).toEqual([1]);
    });

    it('still matches values that genuinely contain \\0 within a single row', () => {
      const filter = new SubstringFilter();
      filter.indexColumn(0, ['foo\0bar', 'baz']);

      expect(filter.filterBySubstring(0, 'foo\0bar')).toEqual([0]);
      expect(filter.contains(0, 'foo\0bar')).toBe(true);
      expect(filter.filterBySubstring(0, 'bar\0baz')).toEqual([]);
    });
  });

  describe('RangeFilterOptimizer null & update correctness', () => {
    it('excludes null, undefined, and NaN rows from range queries and stats', () => {
      const optimizer = new RangeFilterOptimizer();
      optimizer.indexColumn(0, [null as unknown as number, 5, undefined as unknown as number, Number.NaN, 15, 0]);

      const res = optimizer.queryRange(0, -10, 10);
      expect(res).not.toBeNull();
      expect(res!.rows.sort((a, b) => a - b)).toEqual([1, 5]);
      expect(res!.stats).toEqual({ min: 0, max: 5, sum: 5, avg: 2.5, count: 2 });
    });

    it('reflects update() changes in queryRange() without stale sorted indices', () => {
      const optimizer = new RangeFilterOptimizer();
      optimizer.indexColumn(0, [10, 20, 30, 40]);

      optimizer.update(0, 0, 100);
      optimizer.update(0, 3, 15);

      const res = optimizer.queryRange(0, 10, 25);
      expect(res!.rows.sort((a, b) => a - b)).toEqual([1, 3]);
      expect(res!.stats).toEqual({ min: 15, max: 20, sum: 35, avg: 17.5, count: 2 });
    });

    it('returns empty result for inverted or NaN bounds and ignores out-of-bounds update', () => {
      const optimizer = new RangeFilterOptimizer();
      optimizer.indexColumn(0, [1, 2, 3]);

      expect(optimizer.queryRange(0, 5, 1)!.rows).toEqual([]);
      expect(optimizer.queryRange(0, Number.NaN, 10)!.rows).toEqual([]);
      optimizer.update(0, -1, 999);
      optimizer.update(0, 99, 999);
      expect(optimizer.queryRange(0, 0, 10)!.rows.length).toBe(3);
    });
  });

  describe('FilterIndexManager memory accounting & bounds', () => {
    it('replaces existing column memory cleanly without leaking usedMB on re-index', () => {
      const manager = new FilterIndexManager({ maxMemoryMB: 1 });
      manager.indexColumn(0, 1000, (r) => r, 'float64');
      const firstUsed = manager.getMemoryStats().usedMB;
      expect(firstUsed).toBeGreaterThan(0);

      manager.indexColumn(0, 1000, (r) => r * 2, 'float64');
      expect(manager.getMemoryStats().usedMB).toBeCloseTo(firstUsed, 10);

      manager.clearColumn(0);
      expect(manager.getMemoryStats().usedMB).toBe(0);
    });

    it('ignores out-of-bounds updateRow safely', () => {
      const manager = new FilterIndexManager();
      manager.indexColumn(0, 3, (r) => r + 1, 'int32');
      expect(() => manager.updateRow(0, -1, 10)).not.toThrow();
      expect(() => manager.updateRow(0, 5, 10)).not.toThrow();
      expect(manager.filter(0, { type: 'eq', value: 1 })).toEqual([0]);
    });
  });

  describe('SQLFilterAdapter defensive identifierQuote & exception safety', () => {
    it('rejects unsafe identifierQuote characters', () => {
      const adapter = new SQLFilterAdapter({ quoteIdentifiers: true, identifierQuote: ';--' });
      const state: FieldFilterState = {
        activeFields: ['age'],
        timestamp: 0,
        root: { logic: 'AND', conditions: [{ field: 'age', operator: 'eq', value: 1 }] },
      };
      expect(() => adapter.transform(state)).toThrow(/quote/i);
    });

    it('restores paramStyle if fieldTransform throws during buildNamedSQL', () => {
      let calls = 0;
      const adapter = new SQLFilterAdapter({
        paramStyle: 'dollar',
        fieldTransform: (f) => {
          calls++;
          if (calls === 2) throw new Error('boom');
          return f;
        },
      });
      const state: FieldFilterState = {
        activeFields: ['age'],
        timestamp: 0,
        root: { logic: 'AND', conditions: [{ field: 'age', operator: 'eq', value: 1 }] },
      };
      expect(() => adapter.transform(state)).toThrow('boom');

      const okAdapter = new SQLFilterAdapter({ paramStyle: 'dollar' });
      expect(okAdapter.transform(state).whereClause).toBe('age = $1');
    });
  });

  describe('FilterCompiler extended ReDoS guards', () => {
    it('rejects backreferences and nested brace quantifiers', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const compiler = new FilterCompiler();

      expect(compiler.compile({ operator: 'regex', value: '(a+)\\1' })('aa')).toBe(false);
      expect(compiler.compile({ operator: 'regex', value: '(a{2,}){2,}' })('aaaa')).toBe(false);
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe('RESTFilterAdapter parse safety', () => {
    it('handles empty or missing body in parse()', () => {
      const adapter = new RESTFilterAdapter();
      const parsed = adapter.parse({
        queryString: '',
        params: {},
        body: { logic: 'AND', conditions: [] },
      });
      expect(parsed.activeFields).toEqual([]);
    });
  });
});
