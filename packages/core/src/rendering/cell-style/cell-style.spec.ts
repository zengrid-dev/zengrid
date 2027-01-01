import { toCellClasses, toCellStyle } from './cell-style';

describe('cell-style helpers', () => {
  describe('toCellClasses', () => {
    it('returns empty array for null, undefined, false, or empty string', () => {
      expect(toCellClasses(null)).toEqual([]);
      expect(toCellClasses(undefined)).toEqual([]);
      expect(toCellClasses(false)).toEqual([]);
      expect(toCellClasses('')).toEqual([]);
      expect(toCellClasses('   ')).toEqual([]);
    });

    it('splits whitespace-delimited strings', () => {
      expect(toCellClasses('foo  bar\tbaz')).toEqual(['foo', 'bar', 'baz']);
    });

    it('flattens arrays and skips falsy entries', () => {
      expect(toCellClasses(['a b', null, false, undefined, '', 'c'])).toEqual(['a', 'b', 'c']);
    });
  });

  describe('toCellStyle', () => {
    it('returns empty object for null or undefined', () => {
      expect(toCellStyle(null)).toEqual({});
      expect(toCellStyle(undefined)).toEqual({});
    });

    it('converts camelCase keys to kebab-case and preserves kebab-case and CSS custom props', () => {
      expect(
        toCellStyle({
          backgroundColor: '#111',
          'border-top-width': '2px',
          '--zg-custom': 'red',
          opacity: 0.5,
          zIndex: 0,
        })
      ).toEqual({
        'background-color': '#111',
        'border-top-width': '2px',
        '--zg-custom': 'red',
        opacity: '0.5',
        'z-index': '0',
      });
    });

    it('omits null and undefined property values', () => {
      expect(
        toCellStyle({
          color: '#fff',
          backgroundColor: null,
          fontWeight: undefined,
        })
      ).toEqual({ color: '#fff' });
    });
  });
});
