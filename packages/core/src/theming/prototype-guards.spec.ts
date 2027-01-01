import { createTheme } from './theme-builder';
import { LocaleManager } from '../i18n/locale-manager';
import { createThemeMethods } from '../grid/grid-theme-methods';
import { lightTheme } from './themes/light';

describe('Prototype key guards', () => {
  afterEach(() => {
    delete (Object.prototype as any).pollutedTestKey;
  });

  it('ignores prototype-polluting keys in ThemeBuilder.override / colors', () => {
    const payload = JSON.parse('{"__proto__":{"pollutedTestKey":"yes"},"constructor":{"prototype":{"pollutedTestKey":"yes"}}}');
    const theme = createTheme('light').override(payload).build();
    expect(({} as any).pollutedTestKey).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(theme, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(theme, 'constructor')).toBe(false);
  });

  it('ignores prototype-polluting keys in grid-theme-methods mergeTheme', () => {
    const payload = JSON.parse('{"__proto__":{"pollutedTestKey":"yes"},"prototype":{"pollutedTestKey":"yes"}}');
    const container = document.createElement('div');
    const methods = createThemeMethods({
      container,
      options: {
        theme: { base: lightTheme, override: payload },
      },
    } as any);
    expect(({} as any).pollutedTestKey).toBeUndefined();
    expect(methods.getTheme().id).toBe(lightTheme.id);
    methods.destroyAutoTheme();
  });

  it('rejects prototype-polluting locale codes in LocaleManager.registerLocale', () => {
    for (const code of ['__proto__', 'constructor', 'prototype']) {
      expect(() =>
        LocaleManager.registerLocale({
          code,
          direction: 'ltr',
          dateFormat: 'YYYY-MM-DD',
          timeFormat: 'HH:mm',
          decimalSeparator: '.',
          thousandsSeparator: ',',
          firstDayOfWeek: 0,
        })
      ).toThrow(/locale/i);
    }
    expect(({} as any).pollutedTestKey).toBeUndefined();
  });
});
