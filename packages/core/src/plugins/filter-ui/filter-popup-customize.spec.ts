/**
 * @jest-environment jsdom
 */

import type { ColumnDef } from '../../types';
import { applyTokens, createPartApplier } from './filter-popup-customize';
import { createConditionRow } from './filter-condition-row';
import { createActions, createHeader, createMatchControl } from './filter-popup-dom';
import { getOperatorsForType } from './filter-ui-operators';
import { openFilterPopup } from './filter-popup';
import { OverlayManager } from '../../overlay/overlay-manager';

describe('filter-popup customization and DOM builders', () => {
  const columnDef: ColumnDef = { field: 'price', header: 'Price' };

  describe('applyTokens', () => {
    it('sets CSS custom properties on the popup root', () => {
      const root = document.createElement('div');
      applyTokens(root, { '--zg-filter-radius': '10px', '--zg-filter-bg': '#222' });
      expect(root.style.getPropertyValue('--zg-filter-radius')).toBe('10px');
      expect(root.style.getPropertyValue('--zg-filter-bg')).toBe('#222');
    });

    it('is a no-op when tokens are undefined', () => {
      const root = document.createElement('div');
      applyTokens(root, undefined);
      expect(root.style.length).toBe(0);
    });
  });

  describe('createPartApplier', () => {
    it('returns default element when no customization is supplied', () => {
      const applyPart = createPartApplier(undefined, { columnDef, dataCol: 0 });
      const el = document.createElement('div');
      expect(applyPart('popup', el)).toBe(el);
    });

    it('adds classes (string or array) and inline styles from parts', () => {
      const applyPart = createPartApplier(
        {
          parts: {
            applyBtn: {
              class: ['custom-a custom-b', 'custom-c'],
              style: { 'border-radius': '8px' },
            },
          },
        },
        { columnDef, dataCol: 1 }
      );
      const btn = document.createElement('button');
      const result = applyPart('applyBtn', btn);
      expect(result).toBe(btn);
      expect(result.classList.contains('custom-a')).toBe(true);
      expect(result.classList.contains('custom-b')).toBe(true);
      expect(result.classList.contains('custom-c')).toBe(true);
      expect(result.style.getPropertyValue('border-radius')).toBe('8px');
    });

    it('replaces element when render returns one and layers parts on top', () => {
      const replacement = document.createElement('div');
      replacement.className = 'replaced';
      const render = jest.fn(() => replacement);

      const applyPart = createPartApplier(
        {
          render: { header: render },
          parts: { header: { class: 'layered' } },
        },
        { columnDef, dataCol: 2 }
      );

      const def = document.createElement('div');
      const out = applyPart('header', def);
      expect(render).toHaveBeenCalledWith({
        part: 'header',
        columnDef,
        dataCol: 2,
        defaultElement: def,
      });
      expect(out).toBe(replacement);
      expect(out.classList.contains('replaced')).toBe(true);
      expect(out.classList.contains('layered')).toBe(true);
    });

    it('keeps default element when render returns void', () => {
      const applyPart = createPartApplier(
        { render: { title: () => undefined } },
        { columnDef, dataCol: 0 }
      );
      const def = document.createElement('div');
      expect(applyPart('title', def)).toBe(def);
    });
  });

  describe('createHeader / createMatchControl / createActions', () => {
    it('creates header with title and close button and applies customization', () => {
      const applyPart = createPartApplier(
        { parts: { header: { class: 'hdr-x' }, close: { class: 'cls-x' } } },
        { columnDef, dataCol: 0 }
      );
      const { header, title, closeBtn } = createHeader(
        {
          container: document.createElement('div'),
          overlayManager: {} as any,
          payload: {} as any,
          dataCol: 0,
          columnDef,
          setColumnFilter: jest.fn(),
          clearColumnFilter: jest.fn(),
          getColumnValues: () => [],
          getColumnLabel: (col) => col.header as string,
        },
        applyPart
      );
      expect(header.classList.contains('hdr-x')).toBe(true);
      expect(title.textContent).toBe('Filter: Price');
      expect(closeBtn.classList.contains('cls-x')).toBe(true);
      expect(closeBtn.getAttribute('aria-label')).toBe('Close filter');
    });

    it('creates match control returning initial and updated logic', () => {
      const ctrl = createMatchControl('OR');
      expect(ctrl.getValue()).toBe('OR');
      const select = ctrl.row.querySelector('select') as HTMLSelectElement;
      select.value = 'AND';
      expect(ctrl.getValue()).toBe('AND');
    });

    it('creates actions with optional applyPart', () => {
      const plain = createActions();
      expect(plain.applyBtn.textContent).toBe('Apply');
      expect(plain.clearBtn.textContent).toBe('Clear');

      const applyPart = createPartApplier(
        { parts: { actions: { class: 'act-x' } } },
        { columnDef, dataCol: 0 }
      );
      const custom = createActions(applyPart);
      expect(custom.actions.classList.contains('act-x')).toBe(true);
    });
  });

  describe('createConditionRow', () => {
    it('toggles input visibility by operator valueCount and supports accordion collapse', () => {
      const onRemove = jest.fn();
      const operators = getOperatorsForType('number');
      const row = createConditionRow(
        { operator: 'between', value: [10, 20] },
        operators,
        'number',
        onRemove
      );

      expect(row.operatorSelect.value).toBe('between');
      expect(row.valueInput.value).toBe('10');
      expect(row.valueInputTo.value).toBe('20');
      expect(row.valueInput.style.display).toBe('');
      expect(row.valueInputTo.style.display).toBe('');

      row.operatorSelect.value = 'blank';
      row.operatorSelect.dispatchEvent(new Event('change'));
      expect(row.valueInput.style.display).toBe('none');
      expect(row.valueInputTo.style.display).toBe('none');

      row.operatorSelect.value = 'equals';
      row.operatorSelect.dispatchEvent(new Event('change'));
      row.valueInput.value = '42';

      row.setCollapsed(true);
      expect(row.element.classList.contains('zg-filter-popup__condition--collapsed')).toBe(true);
      expect(row.element.textContent).toContain('42');

      row.setCollapsed(false);
      expect(row.element.classList.contains('zg-filter-popup__condition--collapsed')).toBe(false);

      row.removeBtn.click();
      expect(onRemove).toHaveBeenCalledTimes(1);
    });
  });

  describe('openFilterPopup with render.popup and render.conditions replacements', () => {
    it('mounts into replacement containers and supports input, apply, clear, and close cleanup', () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const overlayManager = OverlayManager.getInstance();
      const setColumnFilter = jest.fn();
      const clearColumnFilter = jest.fn();

      const customPopup = document.createElement('div');
      customPopup.className = 'custom-popup-root';
      const customConditions = document.createElement('div');
      customConditions.className = 'custom-conditions-host';

      const handle = openFilterPopup({
        container,
        overlayManager,
        payload: {
          columnIndex: 0,
          column: columnDef,
          hasActiveFilter: false,
          dropdownType: 'text',
        },
        dataCol: 0,
        columnDef,
        customization: {
          tokens: { '--zg-filter-radius': '12px' },
          render: {
            popup: () => customPopup,
            conditions: () => customConditions,
          },
        },
        setColumnFilter,
        clearColumnFilter,
        getColumnValues: () => ['a', 'b'],
        getColumnLabel: (col) => col.header as string,
      });

      // Replacement popup is mounted in document.body with scoped token.
      expect(customPopup.parentElement).toBe(document.body);
      expect(customPopup.style.getPropertyValue('--zg-filter-radius')).toBe('12px');
      // Condition row is appended into the replacement conditions container.
      expect(customConditions.parentElement).toBe(customPopup);
      const input = customConditions.querySelector('.zg-filter-popup__input') as HTMLInputElement;
      expect(input).not.toBeNull();

      input.value = 'hello';
      const applyBtn = customPopup.querySelector('.zg-filter-popup__btn.primary') as HTMLButtonElement;
      applyBtn.click();

      expect(setColumnFilter).toHaveBeenCalledWith(0, [{ operator: 'contains', value: 'hello' }], 'AND');
      expect(customPopup.parentElement).toBeNull();
      expect(overlayManager.isOpen(customPopup)).toBe(false);

      // Re-open to verify clear & explicit close cleanup.
      const handle2 = openFilterPopup({
        container,
        overlayManager,
        payload: {
          columnIndex: 0,
          column: columnDef,
          hasActiveFilter: true,
          dropdownType: 'text',
        },
        dataCol: 0,
        columnDef,
        customization: {
          render: {
            popup: () => document.createElement('div'),
            conditions: () => document.createElement('div'),
          },
        },
        setColumnFilter,
        clearColumnFilter,
        getColumnValues: () => [],
        getColumnLabel: (col) => col.header as string,
      });
      handle2.close();
      expect(document.body.querySelectorAll('.zg-filter-popup').length).toBe(0);

      // Open again and click Clear.
      openFilterPopup({
        container,
        overlayManager,
        payload: {
          columnIndex: 0,
          column: columnDef,
          hasActiveFilter: true,
          dropdownType: 'text',
        },
        dataCol: 0,
        columnDef,
        customization: {
          render: {
            popup: () => customPopup,
            conditions: () => customConditions,
          },
        },
        setColumnFilter,
        clearColumnFilter,
        getColumnValues: () => [],
        getColumnLabel: (col) => col.header as string,
      });
      const clearBtn = Array.from(customPopup.querySelectorAll('button')).find(
        (b) => b.textContent === 'Clear'
      ) as HTMLButtonElement;
      clearBtn.click();
      expect(clearColumnFilter).toHaveBeenCalledWith(0);
      expect(customPopup.parentElement).toBeNull();

      handle.destroy();
      overlayManager.closeAll();
      container.remove();
    });
  });
});
