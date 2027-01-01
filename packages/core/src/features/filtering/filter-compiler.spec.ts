import { FilterCompiler } from './filter-compiler';

describe('FilterCompiler — text case sensitivity', () => {
  const compiler = new FilterCompiler();

  describe('case-insensitive by default', () => {
    it('contains folds case', () => {
      const p = compiler.compile({ operator: 'contains', value: 'acme' });
      expect(p('ACME Corp')).toBe(true);
      expect(p('acme corp')).toBe(true);
    });

    it('equals folds case for string values (consistent with contains)', () => {
      const p = compiler.compile({ operator: 'equals', value: 'active' });
      expect(p('ACTIVE')).toBe(true);
      expect(p('Active')).toBe(true);
      expect(p('inactive')).toBe(false);
      expect(p(null)).toBe(false);
    });

    it('notEquals folds case for string values', () => {
      const p = compiler.compile({ operator: 'notEquals', value: 'active' });
      expect(p('ACTIVE')).toBe(false);
      expect(p('Churned')).toBe(true);
      expect(p(null)).toBe(true);
    });

    it('startsWith / endsWith fold case', () => {
      const starts = compiler.compile({ operator: 'startsWith', value: 'eu' });
      expect(starts('EU-West')).toBe(true);
      const ends = compiler.compile({ operator: 'endsWith', value: 'WEST' });
      expect(ends('EU-West')).toBe(true);
    });
  });

  describe('caseSensitive: true opts into exact case', () => {
    it('contains requires exact case', () => {
      const p = compiler.compile({ operator: 'contains', value: 'acme', caseSensitive: true });
      expect(p('ACME Corp')).toBe(false);
      expect(p('acme corp')).toBe(true);
    });

    it('equals requires exact case for strings', () => {
      const p = compiler.compile({ operator: 'equals', value: 'Active', caseSensitive: true });
      expect(p('Active')).toBe(true);
      expect(p('active')).toBe(false);
    });
  });

  describe('non-string values are unaffected by case handling', () => {
    it('numeric equals keeps strict identity', () => {
      const p = compiler.compile({ operator: 'equals', value: 100 });
      expect(p(100)).toBe(true);
      expect(p('100')).toBe(false);
    });
  });

  it('caches distinct predicates per caseSensitive flag', () => {
    const ci = compiler.compile({ operator: 'equals', value: 'x' });
    const cs = compiler.compile({ operator: 'equals', value: 'x', caseSensitive: true });
    expect(ci('X')).toBe(true);
    expect(cs('X')).toBe(false);
  });
});
