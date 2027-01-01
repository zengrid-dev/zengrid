import { readFileSync } from 'fs';
import { resolve } from 'path';
import type {
  FilterPartContext,
  FilterPopupCustomization,
  FilterPopupPart,
} from '../index';
import {
  VERSION,
  createCheckboxRenderer,
  createProgressBarRenderer,
  createLinkRenderer,
  createButtonRenderer,
  createDateRangeRenderer,
  createSelectRenderer,
  createChipRenderer,
  createTextEditor,
  createCheckboxEditor,
  createLargeTextEditor,
  createDropdownEditor,
} from '../index';

const pkg = JSON.parse(
  readFileSync(resolve(__dirname, '../../package.json'), 'utf8')
) as { version: string };

describe('core runtime exports contract', () => {
  it('exports VERSION matching package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });

  it('exports all 11 renderer and editor factory functions at runtime', () => {
    const factories = {
      createCheckboxRenderer,
      createProgressBarRenderer,
      createLinkRenderer,
      createButtonRenderer,
      createDateRangeRenderer,
      createSelectRenderer,
      createChipRenderer,
      createTextEditor,
      createCheckboxEditor,
      createLargeTextEditor,
      createDropdownEditor,
    };

    for (const [name, fn] of Object.entries(factories)) {
      expect({ name, type: typeof fn }).toEqual({ name, type: 'function' });
    }
  });

  it('re-exports filter popup customization types', () => {
    const part: FilterPopupPart = 'popup';
    const customization: FilterPopupCustomization = {
      tokens: { '--zg-filter-radius': '4px' },
      render: {
        popup: (ctx: FilterPartContext) => ctx.defaultElement,
      },
    };
    expect(part).toBe('popup');
    expect(customization.tokens?.['--zg-filter-radius']).toBe('4px');
  });
});
