/**
 * @jest-environment jsdom
 */

import { EditorManager } from '../editor-manager';
import type { CellEditor, EditorParams } from '../cell-editor.interface';

/**
 * A minimal editor instance whose committed value we control, so we can drive
 * EditorManager.commitEdit() and observe the column's `valueParser` running.
 */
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

function makeManager(column: any, typed: any, store: Record<number, any>) {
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
  });
  return { mgr, commits, store };
}

describe('EditorManager valueParser', () => {
  it('parses the editor value before it is stored', () => {
    const store = { 0: '£1,000' };
    const column = {
      field: 'revenue',
      editable: true,
      valueParser: ({ newValue }: any) => Number(String(newValue).replace(/[^0-9.-]/g, '')),
    };
    const { mgr } = makeManager(column, '£1,250', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(1250); // parsed number, not the raw string
  });

  it('passes newValue/oldValue/field/data to the parser', () => {
    const store = { 0: 'acme' };
    let seen: any = null;
    const column = {
      field: 'name',
      editable: true,
      valueParser: (p: any) => {
        seen = p;
        return String(p.newValue).toUpperCase();
      },
    };
    const { mgr } = makeManager(column, 'globex', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe('GLOBEX');
    expect(seen).toMatchObject({ field: 'name', newValue: 'globex', oldValue: 'acme' });
    expect(seen.data).toBe(store);
  });

  it('reports the parsed value as the commit newValue (undo/redo + events)', () => {
    const store = { 0: '10' };
    const column = {
      field: 'qty',
      editable: true,
      valueParser: ({ newValue }: any) => Number(newValue),
    };
    const { mgr, commits } = makeManager(column, '42', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(commits).toEqual([{ oldValue: '10', newValue: 42 }]);
  });

  it('stores the raw editor value unchanged when no valueParser is set', () => {
    const store = { 0: 'old' };
    const column = { field: 'name', editable: true };
    const { mgr } = makeManager(column, 'new', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe('new');
  });

  it('returning oldValue from the parser rejects the edit', () => {
    const store = { 0: 5 };
    const column = {
      field: 'qty',
      editable: true,
      // reject anything non-positive
      valueParser: ({ newValue, oldValue }: any) =>
        Number(newValue) > 0 ? Number(newValue) : oldValue,
    };
    const { mgr, commits } = makeManager(column, '-3', store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(store[0]).toBe(5); // unchanged
    expect(commits).toEqual([]); // oldValue === newValue, no change recorded
  });
});
