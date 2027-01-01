/**
 * @jest-environment jsdom
 */

import { RowEditorManager } from '../row-editor-manager';
import type { RowEditorManagerOptions } from '../row-editor-manager';

describe('RowEditorManager (full-row editing)', () => {
  let container: HTMLElement;
  // 3 columns; col 1 is not editable.
  const columns = [
    { field: 'name', editable: true, editor: 'text' },
    { field: 'role', editable: false, editor: 'text' },
    { field: 'region', editable: true, editor: 'text' },
  ];
  let data: any[][];
  let writes: Array<{ row: number; col: number; value: any }>;

  const build = (over: Partial<RowEditorManagerOptions> = {}): RowEditorManager => {
    const mgr = new RowEditorManager({
      container,
      getValue: (row, col) => data[row][col],
      setValue: (row, col, value) => {
        data[row][col] = value;
        writes.push({ row, col, value });
      },
      getColumn: (col) => columns[col],
      getRowData: (row) => data[row],
      getCellElement: (row, col) =>
        container.querySelector(`[data-row="${row}"][data-col="${col}"]`) as HTMLElement,
      getEditableColumns: () =>
        columns.map((c, i) => (c.editable && c.editor ? i : -1)).filter((i) => i >= 0),
      ...over,
    });
    return mgr;
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    // Render cells for row 0.
    for (let col = 0; col < columns.length; col++) {
      const cell = document.createElement('div');
      cell.className = 'zg-cell';
      cell.dataset['row'] = '0';
      cell.dataset['col'] = String(col);
      container.appendChild(cell);
    }
    data = [['Ada', 'Engineer', 'APAC']];
    writes = [];
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens an editor only for editable columns', () => {
    const mgr = build();
    mgr.startRowEdit(0);
    expect(mgr.isEditing()).toBe(true);
    expect(mgr.getEditingRow()).toBe(0);
    // 2 editors (cols 0 and 2), col 1 is not editable
    expect(container.querySelectorAll('.zg-row-editor-cell').length).toBe(2);
  });

  it('commits every changed cell together and reports them', () => {
    const mgr = build();
    mgr.startRowEdit(0);
    // editors render in editable order: index 0 -> col0, index 1 -> col2
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = 'Grace';
    (inputs[1] as HTMLInputElement).value = 'EU-West';

    const ok = mgr.commitRowEdit();
    expect(ok).toBe(true);
    expect(mgr.isEditing()).toBe(false);
    expect(data[0]).toEqual(['Grace', 'Engineer', 'EU-West']);
    expect(writes.map((w) => w.col).sort()).toEqual([0, 2]);
  });

  it('cancel discards all edits without writing', () => {
    const mgr = build();
    mgr.startRowEdit(0);
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = 'Changed';
    mgr.cancelRowEdit();
    expect(mgr.isEditing()).toBe(false);
    expect(data[0]).toEqual(['Ada', 'Engineer', 'APAC']);
    expect(writes).toEqual([]);
  });

  it('fires onCommit only for cells whose value actually changed', () => {
    const commits: Array<{ col: number; oldValue: any; newValue: any }> = [];
    const mgr = build({
      onCommit: (cell, oldValue, newValue) =>
        commits.push({ col: cell.col, oldValue, newValue }),
    });
    mgr.startRowEdit(0);
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = 'Grace'; // changed
    (inputs[1] as HTMLInputElement).value = 'APAC'; // unchanged
    mgr.commitRowEdit();
    expect(commits).toEqual([{ col: 0, oldValue: 'Ada', newValue: 'Grace' }]);
  });

  it('a row validator can veto the commit (returns false, editors stay open)', () => {
    const mgr = build();
    mgr.setRowValidator(({ values }) => (values[0] === 'Bad' ? 'nope' : true));
    mgr.startRowEdit(0);
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = 'Bad';
    const ok = mgr.commitRowEdit();
    expect(ok).toBe(false);
    expect(mgr.isEditing()).toBe(true); // still open
    expect(writes).toEqual([]);
    // fixing it lets the commit through
    (inputs[0] as HTMLInputElement).value = 'Good';
    expect(mgr.commitRowEdit()).toBe(true);
    expect(data[0][0]).toBe('Good');
  });

  it('a column-level validator blocks the full-row commit (parity with single-cell)', () => {
    // col 0 rejects an empty value via ColumnDef.validator; the text editor's own
    // isValid() passes an empty field (it isn't `required`), so this exercises the
    // column validator path. An empty text input reads back as `null`.
    const cols = [
      {
        field: 'name',
        editable: true,
        editor: 'text',
        validator: ({ value }: { value: unknown }) =>
          value === null || value === '' ? 'Name is required' : true,
      },
      { field: 'role', editable: false, editor: 'text' },
      { field: 'region', editable: true, editor: 'text' },
    ];
    const mgr = build({ getColumn: (col) => cols[col] });
    mgr.startRowEdit(0);
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = '';
    expect(mgr.commitRowEdit()).toBe(false);
    expect(mgr.isEditing()).toBe(true); // blocked, stays open
    expect(writes).toEqual([]);
    // fixing it lets the whole row commit
    (inputs[0] as HTMLInputElement).value = 'Grace';
    expect(mgr.commitRowEdit()).toBe(true);
    expect(data[0][0]).toBe('Grace');
  });

  it('a column validator sees the value AFTER valueParser', () => {
    const seen: unknown[] = [];
    const cols = [
      {
        field: 'name',
        editable: true,
        editor: 'text',
        valueParser: ({ newValue }: { newValue: unknown }) => String(newValue).toUpperCase(),
        validator: ({ value }: { value: unknown }) => {
          seen.push(value);
          return true;
        },
      },
      { field: 'role', editable: false, editor: 'text' },
      { field: 'region', editable: true, editor: 'text' },
    ];
    const mgr = build({ getColumn: (col) => cols[col] });
    mgr.startRowEdit(0);
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = 'grace';
    expect(mgr.commitRowEdit()).toBe(true);
    expect(seen).toEqual(['GRACE']);
    expect(data[0][0]).toBe('GRACE');
  });

  it('a cell whose setValue reports skip records no undo entry and no change', () => {
    const commits: Array<{ col: number; oldValue: any; newValue: any }> = [];
    const emitted: Array<{ row: number; changes: any[] }> = [];
    const fakeEmitter: any = {
      emit: (name: string, payload: any) => {
        if (name === 'edit:rowCommit') emitted.push(payload);
      },
    };
    const mgr = build({
      events: fakeEmitter,
      onCommit: (cell, oldValue, newValue) =>
        commits.push({ col: cell.col, oldValue, newValue }),
      // col 0's valueSetter vetoes the write (applyCellWrite 'skip'); col 2 writes
      setValue: (row, col, value): any => {
        if (col === 0) return 'skip';
        data[row][col] = value;
        writes.push({ row, col, value });
        return 'cell';
      },
    });
    mgr.startRowEdit(0);
    const inputs = container.querySelectorAll('.zg-row-editor-cell input');
    (inputs[0] as HTMLInputElement).value = 'Vetoed';
    (inputs[1] as HTMLInputElement).value = 'EU-West';

    expect(mgr.commitRowEdit()).toBe(true);
    expect(data[0]).toEqual(['Ada', 'Engineer', 'EU-West']); // col 0 untouched
    expect(commits).toEqual([{ col: 2, oldValue: 'APAC', newValue: 'EU-West' }]);
    expect(emitted).toEqual([
      { row: 0, changes: [{ col: 2, field: 'region', oldValue: 'APAC', newValue: 'EU-West' }] },
    ]);
  });

  it('emits edit:rowStart / edit:rowCommit / edit:rowCancel', () => {
    const events: string[] = [];
    const fakeEmitter: any = {
      emit: (name: string) => events.push(name),
    };
    const mgr = build({ events: fakeEmitter });
    mgr.startRowEdit(0);
    mgr.commitRowEdit();
    mgr.startRowEdit(0);
    mgr.cancelRowEdit();
    expect(events).toEqual([
      'edit:rowStart',
      'edit:rowCommit',
      'edit:rowStart',
      'edit:rowCancel',
    ]);
  });
});
