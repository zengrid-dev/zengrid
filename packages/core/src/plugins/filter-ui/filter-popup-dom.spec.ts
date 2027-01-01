import { inheritGridTheme } from './filter-popup-dom';

describe('inheritGridTheme', () => {
  it('copies inline --zg-* theme vars from the container onto the popup', () => {
    const container = document.createElement('div');
    container.style.setProperty('--zg-bg-primary', '#1a1714');
    container.style.setProperty('--zg-text-primary', '#f6f1e7');
    // Non-theme inline props must not leak onto the popup.
    container.style.setProperty('position', 'relative');

    const popup = document.createElement('div');
    inheritGridTheme(popup, container);

    expect(popup.style.getPropertyValue('--zg-bg-primary')).toBe('#1a1714');
    expect(popup.style.getPropertyValue('--zg-text-primary')).toBe('#f6f1e7');
    expect(popup.style.getPropertyValue('position')).toBe('');
  });

  it('mirrors the theme markers for dark mode', () => {
    const container = document.createElement('div');
    container.setAttribute('data-zg-theme', 'brand-dark');
    container.setAttribute('data-theme', 'dark');
    container.classList.add('zg-theme-dark');

    const popup = document.createElement('div');
    inheritGridTheme(popup, container);

    expect(popup.getAttribute('data-zg-theme')).toBe('brand-dark');
    expect(popup.getAttribute('data-theme')).toBe('dark');
    expect(popup.classList.contains('zg-theme-dark')).toBe(true);
  });

  it('does not add theme markers the container lacks and clears stale dark class', () => {
    const container = document.createElement('div');
    container.setAttribute('data-theme', 'light');

    const popup = document.createElement('div');
    popup.classList.add('zg-theme-dark');
    inheritGridTheme(popup, container);

    expect(popup.getAttribute('data-theme')).toBe('light');
    expect(popup.hasAttribute('data-zg-theme')).toBe(false);
    expect(popup.classList.contains('zg-theme-dark')).toBe(false);
  });

  it('preserves filter-token overrides already set on the popup', () => {
    const container = document.createElement('div');
    container.style.setProperty('--zg-bg-primary', '#1a1714');

    const popup = document.createElement('div');
    popup.style.setProperty('--zg-filter-radius', '12px');
    inheritGridTheme(popup, container);

    expect(popup.style.getPropertyValue('--zg-filter-radius')).toBe('12px');
    expect(popup.style.getPropertyValue('--zg-bg-primary')).toBe('#1a1714');
  });
});
