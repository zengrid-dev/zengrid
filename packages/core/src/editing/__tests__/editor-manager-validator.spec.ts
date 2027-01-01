/**
 * @jest-environment jsdom
 */

import { EditorManager } from '../editor-manager';
import type { CellEditor, EditorParams } from '../cell-editor.interface';
import type { InvalidEditMode } from '../../types';

/** A minimal editor whose committed value we control. */
function fakeEditor(returnValue: any): CellEditor {
  return {
    init(container: HTMLElement, _value: any, _params: EditorParams): void {
      container.appendChild(document.createElement('input'));
    },
    getValue: () => returnValue,
    focus() {},
    destroy() {},
  };
}

function makeManager(
  column: any,
  typed: any,
  store: Record<number, any>,
  invalidEditMode?: InvalidEditMode
) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const cellEl = document.createElement('div');
  cellEl.className = 'zg-cell';
  cellEl.setAttribute('data-row', '0');
  cellEl.setAttribute('data-col', '0');
  container.appendChild(cellEl);

  column.editor = fakeEditor(typed);

  const commits: Array<{ oldValue: any; newValue: any }> = [];
  const mgr = new EditorManager({
    container,
    getValue: (_r, c) => store[c],
    setValue: (_r, c, v) => {
      store[c] = v;
    },
    getColumn: () => column,
    getRowData: () => store,
    getCellElement: () => cellEl,
    onCommit: (_cell, oldValue, newValue) => commits.push({ oldValue, newValue }),
    invalidEditMode,
  });
  return { mgr, commits, store, container, cellEl };
}

describe('EditorManager column validator', () => {
  it('blocks an invalid commit and keeps the editor open (default block mode)', () => {
    const store = { 0: 5 };
    const column = {
      field: 'qty',
      editable: true,
      validator: ({ value }: any) => (value as number) > 0 || 'Must be positive',
    };
    const { mgr, commits, container } = makeManager(column, -3, store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(5); // unchanged
    expect(commits).toEqual([]);
    expect(mgr.isEditing()).toBe(true); // editor still open
    expect(container.querySelector('.zg-editor-error')?.textContent).toBe('Must be positive');
  });

  it('accepts a valid value and stores it', () => {
    const store = { 0: 5 };
    const column = {
      field: 'qty',
      editable: true,
      validator: ({ value }: any) => (value as number) > 0 || 'Must be positive',
    };
    const { mgr, commits } = makeManager(column, 42, store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(42);
    expect(commits).toEqual([{ oldValue: 5, newValue: 42 }]);
    expect(mgr.isEditing()).toBe(false);
  });

  it("'revert' mode discards the invalid value and closes the editor", () => {
    const store = { 0: 5 };
    const column = {
      field: 'qty',
      editable: true,
      validator: ({ value }: any) => (value as number) > 0 || 'Must be positive',
    };
    const { mgr, commits } = makeManager(column, -3, store, 'revert');

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(5); // restored
    expect(commits).toEqual([]);
    expect(mgr.isEditing()).toBe(false); // editor closed
  });

  it("'commit' mode writes the value but flags the cell invalid", () => {
    const store = { 0: 5 };
    const column = {
      field: 'qty',
      editable: true,
      validator: ({ value }: any) => (value as number) > 0 || 'Must be positive',
    };
    const { mgr, cellEl } = makeManager(column, -3, store, 'commit');

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(-3); // written despite failing
    expect(cellEl.classList.contains('zg-cell-invalid')).toBe(true);
  });

  it('validates the parsed value and sees the whole row (cross-field context)', () => {
    const store: Record<number, any> = { 0: 100, 1: 200 };
    let seen: any = null;
    const column = {
      field: 'min',
      editable: true,
      // reject when the new min exceeds the sibling max (col 1)
      validator: (p: any) => {
        seen = p;
        return p.value <= p.data[1] || 'Min cannot exceed Max';
      },
    };
    const { mgr } = makeManager(column, 300, store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(100); // blocked
    expect(seen).toMatchObject({ value: 300, oldValue: 100, row: 0, col: 0, field: 'min' });
    expect(seen.data).toBe(store);
  });

  it('runs after valueParser (validates the stored value, not the raw string)', () => {
    const store = { 0: '£10' };
    let seenValue: any = null;
    const column = {
      field: 'price',
      editable: true,
      valueParser: ({ newValue }: any) => Number(String(newValue).replace(/[^0-9.-]/g, '')),
      validator: ({ value }: any) => {
        seenValue = value;
        return value >= 0 || 'No negatives';
      },
    };
    const { mgr } = makeManager(column, '£1,250', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(seenValue).toBe(1250); // parsed, not '£1,250'
    expect(store[0]).toBe(1250);
  });

  it('accepts a { valid, message } result shape', () => {
    const store = { 0: 'ok' };
    const column = {
      field: 'name',
      editable: true,
      validator: ({ value }: any) =>
        String(value).length >= 3 ? true : { valid: false, message: 'Too short' },
    };
    const { mgr, container } = makeManager(column, 'ab', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe('ok');
    expect(container.querySelector('.zg-editor-error')?.textContent).toBe('Too short');
  });
});
