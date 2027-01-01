import { FilterCompiler } from './filter-compiler';

describe('FilterCompiler — bigint precision', () => {
  const compiler = new FilterCompiler();

  // Two 64-bit IDs that differ only past Number.MAX_SAFE_INTEGER (2^53 - 1), so
  // Number()-based comparison would treat them as equal.
  const A = 9007199254740993n; // 2^53 + 1
  const B = 9007199254740992n; // 2^53

  it('equals distinguishes IDs beyond MAX_SAFE_INTEGER', () => {
    const p = compiler.compile({ operator: 'equals', value: A });
    expect(p(A)).toBe(true);
    expect(p(B)).toBe(false);
    // Number() would have collapsed both to 9007199254740992.
    expect(Number(A)).toBe(Number(B));
  });

  it('equals coerces numeric-string and number cells to bigint', () => {
    const p = compiler.compile({ operator: 'equals', value: 123456789012345678n });
    expect(p('123456789012345678')).toBe(true);
    expect(p('123456789012345679')).toBe(false);
    expect(p(42n)).toBe(false);
    expect(p(1.5)).toBe(false);
    expect(p(null)).toBe(false);
  });

  it('notEquals treats non-integer cells as not equal', () => {
    const p = compiler.compile({ operator: 'notEquals', value: A });
    expect(p(A)).toBe(false);
    expect(p(B)).toBe(true);
    expect(p(null)).toBe(true);
    expect(p('nope')).toBe(true);
  });

  it('ordering operators compare precisely', () => {
    const gt = compiler.compile({ operator: 'greaterThan', value: B });
    expect(gt(A)).toBe(true);
    expect(gt(B)).toBe(false);

    const gte = compiler.compile({ operator: 'greaterThanOrEqual', value: B });
    expect(gte(B)).toBe(true);

    const lt = compiler.compile({ operator: 'lessThan', value: A });
    expect(lt(B)).toBe(true);
    expect(lt(A)).toBe(false);

    const lte = compiler.compile({ operator: 'lessThanOrEqual', value: A });
    expect(lte(A)).toBe(true);
  });

  it('between checks an arbitrary-precision integer range', () => {
    const p = compiler.compile({ operator: 'between', value: [B, A] });
    expect(p(B)).toBe(true);
    expect(p(A)).toBe(true);
    expect(p(B - 1n)).toBe(false);
    expect(p(A + 1n)).toBe(false);
    expect(p(null)).toBe(false);
  });

  it('caches bigint conditions without throwing on JSON.stringify', () => {
    // A plain JSON.stringify of a bigint throws; the compiler must not.
    expect(() => compiler.compile({ operator: 'equals', value: A })).not.toThrow();
    expect(() => compiler.compile({ operator: 'between', value: [B, A] })).not.toThrow();
    // Distinct values must not collide in the cache.
    const pa = compiler.compile({ operator: 'equals', value: A });
    const pb = compiler.compile({ operator: 'equals', value: B });
    expect(pa(A)).toBe(true);
    expect(pb(A)).toBe(false);
  });

  it('leaves ordinary number filtering (floats) unchanged', () => {
    const gt = compiler.compile({ operator: 'greaterThan', value: 10.5 });
    expect(gt(11)).toBe(true);
    expect(gt(10)).toBe(false);
    const between = compiler.compile({ operator: 'between', value: [1.5, 3.5] });
    expect(between(2)).toBe(true);
    expect(between(4)).toBe(false);
  });
});
