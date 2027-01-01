import { getOperatorsForType, restrictOperators, buildCondition } from './filter-ui-operators';

describe('bigint filter type', () => {
  it('offers the numeric comparison operators', () => {
    const bigint = getOperatorsForType('bigint');
    expect(bigint.map((op) => op.value)).toEqual(
      getOperatorsForType('number').map((op) => op.value)
    );
  });

  it('parses a single value to a precise BigInt', () => {
    const cond = buildCondition('equals', 'bigint', '9007199254740993', '');
    expect(cond.value).toBe(9007199254740993n);
  });

  it('tolerates digit grouping and a trailing n', () => {
    expect(buildCondition('equals', 'bigint', '1,234,567', '').value).toBe(1234567n);
    expect(buildCondition('equals', 'bigint', '42n', '').value).toBe(42n);
    expect(buildCondition('lessThan', 'bigint', '-10', '').value).toBe(-10n);
  });

  it('parses both bounds of a between condition', () => {
    const cond = buildCondition('between', 'bigint', '100', '200');
    expect(cond.value).toEqual([100n, 200n]);
  });

  it('keeps the raw string when the input is not an integer', () => {
    expect(buildCondition('equals', 'bigint', 'abc', '').value).toBe('abc');
    expect(buildCondition('equals', 'bigint', '1.5', '').value).toBe('1.5');
  });
});

describe('restrictOperators', () => {
  const text = getOperatorsForType('text');
  const number = getOperatorsForType('number');

  it('returns the full set when filterOptions is absent or empty', () => {
    expect(restrictOperators(text, undefined)).toBe(text);
    expect(restrictOperators(text, [])).toBe(text);
  });

  it('narrows and preserves the requested order', () => {
    const result = restrictOperators(text, ['equals', 'contains']);
    expect(result.map((op) => op.value)).toEqual(['equals', 'contains']);
  });

  it('drops operators not in the type set', () => {
    // 'greaterThan' is a number operator, not a text one.
    const result = restrictOperators(text, ['contains', 'greaterThan']);
    expect(result.map((op) => op.value)).toEqual(['contains']);
  });

  it('falls back to the full set when nothing matches', () => {
    const result = restrictOperators(number, ['regex']);
    expect(result).toBe(number);
  });
});
