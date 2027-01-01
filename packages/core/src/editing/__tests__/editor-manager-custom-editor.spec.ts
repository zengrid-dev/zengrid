/**
 * @jest-environment jsdom
 */

import { EditorManager } from '../editor-manager';
import type { CellEditor, EditorParams } from '../cell-editor.interface';

// A custom edit component: counts how many times it is constructed/inited so we
// can prove a fresh instance is created per edit when supplied as a class.
let constructed = 0;
let inited = 0;
class CountingEditor implements CellEditor<any> {
  value: any = null;
  constructor() {
    constructed++;
  }
  init(container: HTMLElement, value: any, _params: EditorParams): void {
    inited++;
    this.value = value === undefined ? '' : value;
    const input = document.createElement('input');
    input.value = String(this.value);
    container.appendChild(input);
  }
  getValue() {
    return String(this.value).toUpperCase();
  }
  focus() {}
  destroy() {}
}

function makeManager(column: any, store: Record<number, any>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const cellEl = document.createElement('div');
  cellEl.className = 'zg-cell';
  cellEl.setAttribute('data-row', '0');
  cellEl.setAttribute('data-col', '0');
  container.appendChild(cellEl);

  const mgr = new EditorManager({
    container,
    getValue: (_r, c) => store[c],
    setValue: (_r, c, v) => {
      store[c] = v;
    },
    getColumn: () => column,
    getRowData: () => store,
    getCellElement: () => cellEl,
  });
  return mgr;
}

describe('EditorManager custom editor (class form)', () => {
  beforeEach(() => {
    constructed = 0;
    inited = 0;
  });

  it('instantiates a CellEditor class and commits its value', () => {
    const store = { 0: 'acme' };
    const mgr = makeManager({ field: 'name', editable: true, editor: CountingEditor }, store);

    mgr.startEdit({ row: 0, col: 0 });
    expect(constructed).toBe(1);
    mgr.commitEdit();

    expect(store[0]).toBe('ACME'); // editor's getValue() applied
  });

  it('creates a fresh instance for each edit', () => {
    const store = { 0: 'a' };
    const mgr = makeManager({ field: 'name', editable: true, editor: CountingEditor }, store);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();
    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(constructed).toBe(2);
    expect(inited).toBe(2);
  });

  it('still accepts a ready-made editor instance', () => {
    const store = { 0: 'x' };
    const instance = new CountingEditor();
    const mgr = makeManager({ field: 'name', editable: true, editor: instance }, store);

    constructed = 0; // reset after the manual construction
    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(constructed).toBe(0); // no new instance built — the instance was reused
    expect(store[0]).toBe('X');
  });
});
