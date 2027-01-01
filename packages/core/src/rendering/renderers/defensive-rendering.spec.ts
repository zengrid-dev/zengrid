/**
 * @jest-environment jsdom
 */

import { isValidUrl, sanitizeUrl, escapeHtml } from './renderer-utils';
import { LinkRenderer } from './link/link-renderer';
import { AdvancedCellRenderer } from './advanced-cell/advanced-cell-renderer';
import { ButtonRenderer } from './button/button-renderer';
import { DateRangeRenderer } from './date-range/date-range-renderer';
import { TextHeaderRenderer } from '../headers/renderers/text-header-renderer';
import { IconHeaderRenderer } from '../headers/renderers/icon-header-renderer';
import { FilterableHeaderRenderer } from '../headers/renderers/filterable-header-renderer';
import { SortableHeaderRenderer } from '../headers/renderers/sortable-header-renderer';
import type { RenderParams } from './renderer.interface';
import type { HeaderRenderParams } from '../headers/header-renderer.interface';

function makeCellParams(value: any, overrides: Partial<RenderParams> = {}): RenderParams {
  return {
    cell: { row: 0, col: 0 },
    position: { x: 0, y: 0, width: 150, height: 30 },
    value,
    column: { field: 'f', header: 'F' },
    rowData: { f: value },
    isSelected: false,
    isActive: false,
    isEditing: false,
    ...overrides,
  } as RenderParams;
}

function makeHeaderParams(overrides: Partial<HeaderRenderParams> = {}): HeaderRenderParams {
  return {
    columnIndex: 0,
    column: { field: 'col', header: 'Col', sortable: true, filterable: true },
    config: { text: 'Col', type: 'text', interactive: true },
    width: 140,
    height: 40,
    ...overrides,
  };
}

describe('Defensive rendering checks', () => {
  describe('URL policy (renderer-utils + LinkRenderer)', () => {
    it('allows http, https, and mailto URLs', () => {
      expect(isValidUrl('https://example.com/path?a=1')).toBe(true);
      expect(isValidUrl('http://example.com')).toBe(true);
      expect(isValidUrl('mailto:user@example.com')).toBe(true);
      expect(sanitizeUrl('https://example.com/path')).toBe('https://example.com/path');
      expect(sanitizeUrl('/docs/getting-started')).toBe('/docs/getting-started');
      expect(sanitizeUrl('#section')).toBe('#section');
      expect(sanitizeUrl('?page=2')).toBe('?page=2');
      expect(sanitizeUrl('docs/guide')).toBe('docs/guide');
    });

    it('rejects non-allowlisted URL schemes and control-char obfuscation', () => {
      const disallowed = [
        'javascript:void(0)',
        'JAVASCRIPT:void(0)',
        'java\tscript:void(0)',
        'java\nscript:void(0)',
        'vbscript:msgbox(1)',
        'data:text/html,hello',
        'file:///etc/passwd',
      ];
      for (const candidate of disallowed) {
        expect(isValidUrl(candidate)).toBe(false);
        expect(sanitizeUrl(candidate)).toBeNull();
      }
    });

    it('strips href and blocks navigation for disallowed URLs in LinkRenderer', () => {
      const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
      const onClick = jest.fn(() => true);
      const renderer = new LinkRenderer({ target: '_blank', onClick });
      const el = document.createElement('div');
      renderer.render(el, makeCellParams('javascript:void(0)'));

      const anchor = el.querySelector('a') as HTMLAnchorElement;
      expect(anchor.getAttribute('href')).toBeNull();
      expect(anchor.getAttribute('aria-disabled')).toBe('true');

      anchor.click();
      expect(openSpy).not.toHaveBeenCalled();
      openSpy.mockRestore();
    });

    it('does not prepend urlPrefix onto disallowed schemes', () => {
      const renderer = new LinkRenderer({ urlPrefix: 'https://example.com/' });
      const el = document.createElement('div');
      renderer.render(el, makeCellParams('data:text/plain,hi'));
      const anchor = el.querySelector('a') as HTMLAnchorElement;
      expect(anchor.getAttribute('href')).toBeNull();
    });

    it('handles escapeHtml deterministically', () => {
      expect(escapeHtml('<b>a & "b"</b>')).toBe('&lt;b&gt;a &amp; "b"&lt;/b&gt;');
    });
  });

  describe('DOM-safe icon, button, header, and date-range rendering', () => {
    it('renders AdvancedCellRenderer icon value as text, not HTML', () => {
      const renderer = new AdvancedCellRenderer({
        elements: [{ type: 'icon', getValue: (p) => p.value }],
      });
      const el = document.createElement('div');
      renderer.render(el, makeCellParams('<b>not-html</b>'));
      const iconEl = el.querySelector('.zg-cell-advanced__icon') as HTMLElement;
      expect(iconEl.textContent).toBe('<b>not-html</b>');
      expect(iconEl.querySelector('b')).toBeNull();
    });

    it('renders ButtonRenderer icon option as text, not HTML', () => {
      const renderer = new ButtonRenderer({
        label: 'Save',
        icon: '<em>i</em>',
        onClick: jest.fn(),
      });
      const el = document.createElement('div');
      renderer.render(el, makeCellParams('x'));
      const iconEl = el.querySelector('.button-icon') as HTMLElement;
      expect(iconEl.textContent).toBe('<em>i</em>');
      expect(iconEl.querySelector('em')).toBeNull();
    });

    it('renders header icons and indicators as text, not HTML', () => {
      const markup = '<span class="raw-tag">X</span>';

      const textEl = document.createElement('div');
      new TextHeaderRenderer().render(
        textEl,
        makeHeaderParams({
          config: {
            text: 'A',
            type: 'text',
            interactive: false,
            leadingIcon: { content: markup, position: 'leading' },
          },
        })
      );
      expect(textEl.querySelector('.raw-tag')).toBeNull();
      expect(textEl.querySelector('.zg-header-icon')?.textContent).toBe(markup);

      const iconEl = document.createElement('div');
      const iconRenderer = new IconHeaderRenderer();
      iconRenderer.render(
        iconEl,
        makeHeaderParams({
          config: {
            text: '',
            type: 'icon',
            interactive: false,
            leadingIcon: { content: markup, position: 'leading' },
          },
        })
      );
      expect(iconEl.querySelector('.raw-tag')).toBeNull();
      iconRenderer.update(
        iconEl,
        makeHeaderParams({
          config: {
            text: '',
            type: 'icon',
            interactive: false,
            leadingIcon: { content: '<i>Y</i>', position: 'leading' },
          },
        })
      );
      expect(iconEl.querySelector('i')).toBeNull();
      expect(iconEl.querySelector('.zg-header-icon')?.textContent).toBe('<i>Y</i>');

      const sortEl = document.createElement('div');
      new SortableHeaderRenderer().render(
        sortEl,
        makeHeaderParams({
          sortDirection: 'asc',
          config: {
            text: 'S',
            type: 'sortable',
            interactive: true,
            sortIndicator: { show: true, ascIcon: markup, descIcon: markup },
          },
        })
      );
      expect(sortEl.querySelector('.raw-tag')).toBeNull();
      expect(sortEl.querySelector('.zg-sort-indicator')?.textContent).toContain(markup);

      const filterEl = document.createElement('div');
      new FilterableHeaderRenderer().render(
        filterEl,
        makeHeaderParams({
          config: {
            text: 'F',
            type: 'filterable',
            interactive: true,
            filterIndicator: { show: true, icon: markup },
          },
        })
      );
      expect(filterEl.querySelector('.raw-tag')).toBeNull();
      expect(filterEl.querySelector('.zg-filter-trigger')?.textContent).toBe(markup);
    });

    it('accepts safe colors in DateRangeRenderer and rejects unsafe CSS values', () => {
      const safeEl = document.createElement('div');
      new DateRangeRenderer({
        chipStyle: true,
        startColor: '#123456',
        endColor: '#abcdef',
      }).render(safeEl, makeCellParams({ start: '2026-01-01', end: '2026-01-10' }));
      const safeStart = safeEl.querySelector('.zg-date-range-start') as HTMLElement;
      expect(safeStart.style.color).toBe('rgb(18, 52, 86)');

      const unsafeEl = document.createElement('div');
      new DateRangeRenderer({
        chipStyle: true,
        startColor: 'red; position: fixed',
        endColor: 'blue; z-index: 99',
      }).render(unsafeEl, makeCellParams({ start: '2026-01-01', end: '2026-01-10' }));
      const unsafeStart = unsafeEl.querySelector('.zg-date-range-start') as HTMLElement;
      expect(unsafeStart.style.position).toBe('');
      expect(unsafeStart.style.color).toBe('rgb(25, 118, 210)');
    });
  });
});
