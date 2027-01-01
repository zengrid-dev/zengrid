/**
 * @jest-environment jsdom
 */

import { EditorManager } from '../editor-manager';
import type { CellEditor, EditorParams } from '../cell-editor.interface';
import { applyCellWrite } from '../../plugins/editing/apply-cell-write';
import { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';

/**
 * Mirrors the editing plugin's setValue wiring: the write goes through
 * applyCellWrite (so a column `valueSetter` owns the save) and the resulting
 * CellWriteMode is handed back to the manager.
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

function makeManager(column: any, typed: any, rowData: any[]) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const cellEl = document.createElement('div');
  cellEl.className = 'zg-cell';
  container.appendChild(cellEl);

  column.editor = fakeEditor(typed);

  const events = new EventEmitter<GridEvents>();
  const emitted: string[] = [];
  for (const name of ['edit:start', 'edit:commit', 'edit:cancel', 'edit:end'] as const) {
    events.on(name, () => emitted.push(name));
  }

  const commits: Array<{ oldValue: any; newValue: any }> = [];
  const mgr = new EditorManager({
    container,
    events,
    getValue: () => rowData[0],
    setValue: (row, col, value) =>
      applyCellWrite({
        rowData,
        dataCol: col,
        column,
        value,
        columns: [column],
        oldValue: rowData[0],
        row,
      }),
    getColumn: () => column,
    getRowData: () => rowData,
    getCellElement: () => cellEl,
    onCommit: (_cell, oldValue, newValue) => commits.push({ oldValue, newValue }),
  });
  return { mgr, commits, emitted };
}

describe('EditorManager valueSetter lifecycle', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('a valueSetter returning false produces no undo entry and no edit:commit', () => {
    const rowData = ['Acme'];
    const column = { field: 'name', editable: true, valueSetter: () => false };
    const { mgr, commits, emitted } = makeManager(column, 'Globex', rowData);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(rowData[0]).toBe('Acme'); // valueSetter rejected the write
    expect(commits).toEqual([]); // no undo entry
    expect(emitted).not.toContain('edit:commit');
    expect(emitted).toContain('edit:start');
    expect(emitted).toContain('edit:end'); // the editor still closes
    expect(emitted).not.toContain('edit:cancel');
    expect(mgr.isEditing()).toBe(false);
  });

  it('a valueSetter accepting the write still records undo and emits edit:commit', () => {
    const rowData = ['Acme'];
    const column = {
      field: 'name',
      editable: true,
      valueSetter: ({ newValue, data }: any) => {
        data[0] = newValue;
      },
    };
    const { mgr, commits, emitted } = makeManager(column, 'Globex', rowData);

    mgr.startEdit({ row: 0, col: 0 });
    mgr.commitEdit();

    expect(rowData[0]).toBe('Globex');
    expect(commits).toEqual([{ oldValue: 'Acme', newValue: 'Globex' }]);
    expect(emitted).toEqual(['edit:start', 'edit:commit', 'edit:end']);
    expect(mgr.isEditing()).toBe(false);
  });
});
