import { Zengrid, TextEditor, type ColumnDef } from '../../index';

const meta = { actor: 'test', origin: 'human' } as const;
const id: ColumnDef = { field: 'id', header: 'ID', sourceIndex: 0 };
const key: ColumnDef = {
  field: 'key',
  header: 'Key',
  sourceIndex: 1,
  editable: true,
  editor: TextEditor,
};
const note: ColumnDef = { ...key, field: 'note', header: 'Note', sourceIndex: 2 };
const copy: ColumnDef = {
  field: 'copy',
  header: 'Copy',
  sourceIndex: null,
  valueGetter: ({ data }) => (data as string[])[1],
};
let host: HTMLDivElement;
let grid: Zengrid;
let data: string[][];

function mount(columns = [id, key, note], fullRow = false) {
  host = document.createElement('div');
  Object.defineProperties(host, { clientWidth: { value: 640 }, clientHeight: { value: 320 } });
  document.body.appendChild(host);
  data = [
    ['A', 'a', 'first'],
    ['B', 'b', 'second'],
    ['C', 'c', 'third'],
  ];
  grid = new Zengrid(host, {
    columns,
    colCount: columns.length,
    rowCount: 0,
    rowHeight: 30,
    colWidth: 110,
    getRowId: (row) => (row as string[])[0],
    editing: fullRow ? { editType: 'fullRow' } : undefined,
  });
  grid.setData(data);
  grid.sort.apply([{ column: 1, direction: 'desc' }]);
  grid.filter.set(0, 'notEquals', 'A');
}
afterEach(() => {
  grid?.destroy();
  host?.remove();
});

it('commits a sorted full row to one ID in one undoable batch', () => {
  mount(undefined, true);
  grid.editing.startRowEdit(0, 1);
  const fields = host.querySelectorAll<HTMLInputElement>('.zg-row-editor-cell input');
  expect(fields).toHaveLength(2);
  fields[0].value = 'aa';
  fields[1].value = 'changed';
  grid.editing.stopRowEdit();
  expect(data).toEqual([
    ['A', 'a', 'first'],
    ['B', 'b', 'second'],
    ['C', 'aa', 'changed'],
  ]);
  expect(grid.mutations.getHistory()).toHaveLength(1);
  expect(grid.mutations.getHistory()[0].entries.map((e) => e.rowId)).toEqual(['C', 'C']);
  grid.undoRedo.undo();
  expect(data[2]).toEqual(['C', 'c', 'third']);
  grid.undoRedo.redo();
  expect(data[2]).toEqual(['C', 'aa', 'changed']);
});

it('retains the original row during a live sort and reports the committed source cell', () => {
  mount();
  const commit = jest.fn();
  grid.on('edit:commit', commit);
  grid.editing.startEdit({ row: 0, col: 2 }, 'changed');
  grid.mutations.proposeCell({ sourceRow: 1, col: 1, value: 'z' }, meta);
  grid.editing.commitEdit();
  expect(data[1][2]).toBe('second');
  expect(data[2][2]).toBe('changed');
  expect(commit).toHaveBeenCalledWith(expect.objectContaining({ cell: { row: 2, col: 2 } }));
});

it('follows the original field through a replacement schema', () => {
  mount();
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.updateOptions({ columns: [id, note, key] });
  grid.editing.commitEdit();
  expect(data[2]).toEqual(['C', 'new', 'third']);
});

it('does not redirect an edit after its field disappears', () => {
  mount();
  const commit = jest.fn();
  grid.on('edit:commit', commit);
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.updateOptions({ columns: [id, note] });
  grid.editing.commitEdit();
  expect(data[2]).toEqual(['C', 'c', 'third']);
  expect(commit).not.toHaveBeenCalled();
  expect(grid.mutations.canUndo()).toBe(false);
});

it('does not write to a replacement row at the same view position', () => {
  mount();
  grid.editing.startEdit({ row: 0, col: 2 }, 'changed');
  const next = [['X', 'x', 'keep']];
  grid.setData(next);
  grid.editing.commitEdit();
  expect(next[0][2]).toBe('keep');
  expect(grid.mutations.canUndo()).toBe(false);
});

it.each(['edit', 'fill', 'paste'])(
  'applies raw getter filters to the final row on %s',
  async (kind) => {
    mount([id, key, copy]);
    grid.filter.setQuick('c', [2]);
    if (kind === 'edit') {
      grid.editing.startEdit({ row: 0, col: 1 }, 'new');
      grid.editing.commitEdit();
    } else if (kind === 'fill') {
      grid.autofill.applyToGrid({ targets: [{ viewRow: 0, viewCol: 1, value: 'new' }] });
    } else {
      const old = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          read: async () => [
            { types: ['text/plain'], getType: async () => ({ text: async () => 'new' }) },
          ],
        },
      });
      try {
        grid.selection.setActive({ row: 2, col: 1 });
        await grid.getGridApi().getMethod('clipboard', 'paste')!();
      } finally {
        if (old) Object.defineProperty(navigator, 'clipboard', old);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
    expect(data[2][1]).toBe('new');
    expect(grid.rows.getDisplayedRowCount()).toBe(0);
    grid.undoRedo.undo();
    expect(grid.rows.getDisplayedRow(0)).toEqual(['C', 'c', 'c']);
    grid.undoRedo.redo();
    expect(grid.rows.getDisplayedRowCount()).toBe(0);
  }
);

it('keeps active and selected sources aligned during resort, then clears filtered focus', () => {
  mount();
  grid.filter.setQuick('c', [1]);
  grid.selection.selectCell(2, 1);
  grid.mutations.proposeCell({ sourceRow: 1, col: 1, value: 'zc' }, meta);
  expect(grid.getStore().get('selection.active')).toEqual({ row: 1, col: 1 });
  expect(grid.selection.isSelected(2, 1)).toBe(true);
  expect(grid.selection.getActive()).toEqual({ row: 2, col: 1 });
  grid.mutations.proposeCell({ sourceRow: 2, col: 1, value: 'd' }, meta);
  expect(grid.selection.getActive()).toBeNull();
});

it.each([true, false, undefined])('blocks editing a virtual field with editable=%s', (editable) => {
  mount([id, key, { ...copy, editable, editor: TextEditor }]);
  const started = jest.fn();
  grid.on('edit:start', started);
  grid.editing.startEdit({ row: 0, col: 2 }, 'new');
  expect(grid.editing.isEditing()).toBe(false);
  expect(started).not.toHaveBeenCalled();
  expect(host.querySelector('.zg-editor-container')).toBeNull();
});

it.each(['cell', 'row', 'fill'])(
  'delivers source coordinates to %s callbacks after reordering',
  (kind) => {
    const parsed = jest.fn((p) => p.newValue);
    const validator = jest.fn(() => true);
    const setter = jest.fn((p) => p.setValue('key', p.newValue));
    mount(
      [id, { ...key, valueParser: parsed, validator, valueSetter: setter }, note],
      kind === 'row'
    );
    grid.columns.applyState(grid.columns.getState().map((c, i) => ({ ...c, order: [1, 0, 2][i] })));
    if (kind === 'fill')
      grid.autofill.applyToGrid({ targets: [{ viewRow: 0, viewCol: 0, value: 'cc' }] });
    else {
      grid.editing.startEdit({ row: 0, col: 0 }, 'cc');
      grid.editing.commitEdit();
    }
    expect(data[2][1]).toBe('cc');
    expect(parsed).toHaveBeenCalledWith(expect.objectContaining({ row: 2, field: 'key' }));
    expect(validator).toHaveBeenCalledWith(expect.objectContaining({ row: 2, col: 1 }));
    expect(setter).toHaveBeenCalledWith(expect.objectContaining({ row: 2, field: 'key' }));
  }
);

it('preserves a row ID when an array is reordered in place and replaced during an edit', () => {
  mount();
  grid.editing.startEdit({ row: 0, col: 2 }, 'changed');
  data.reverse();
  grid.setData(data);
  grid.editing.commitEdit();
  expect(data).toEqual([
    ['C', 'c', 'changed'],
    ['B', 'b', 'second'],
    ['A', 'a', 'first'],
  ]);
});

it('retains a sibling write when an unchanged editor is also open, respects setter vetoes', () => {
  mount(
    [
      id,
      {
        ...key,
        valueSetter: (p) => {
          p.setValue('key', p.newValue);
          p.setValue('note', 'sibling');
        },
      },
      { ...note, valueSetter: () => false },
    ],
    true
  );
  grid.editing.startEdit({ row: 0, col: 1 }, 'new');
  grid.editing.commitEdit();
  expect(data[2]).toEqual(['C', 'new', 'sibling']);
  expect(grid.mutations.getHistory()).toHaveLength(1);
  grid.undoRedo.undo();
  expect(data[2]).toEqual(['C', 'c', 'third']);
});

it.each([true, false])('keeps the editor API on the moving view cell (fullRow=%s)', (fullRow) => {
  mount(undefined, fullRow);
  grid.editing.startEdit({ row: 0, col: 2 }, 'change');
  grid.mutations.proposeCell({ sourceRow: 1, col: 1, value: 'z' }, meta);
  expect(grid.editing.getActive()).toEqual({ row: 1, col: 2 });
  if (fullRow) expect(grid.editing.getEditingRow()).toBe(1);
  grid.updateOptions({ columns: [id, note, key] });
  expect(grid.editing.getActive()).toEqual({ row: 1, col: 1 });
  grid.editing.cancelEdit();
});

it.each([true, false])('moves the editing highlight with its editor (fullRow=%s)', (fullRow) => {
  mount(undefined, fullRow);
  grid.editing.startEdit({ row: 0, col: 1 });
  const marker = () =>
    Array.from(host.querySelectorAll<HTMLElement>('.zg-cell-editing'), (e) => [
      e.dataset.row,
      e.dataset.col,
    ]);
  expect(marker()).toEqual([['0', '1']]);
  grid.mutations.proposeCell({ sourceRow: 1, col: 1, value: 'z' }, meta);
  expect(marker()).toEqual([['1', '1']]);
  grid.updateOptions({ columns: [id, note, key] });
  expect(marker()).toEqual([['1', '2']]);
  grid.editing.cancelEdit();
  expect(marker()).toEqual([]);
});

it.each([false, true])(
  'closes once on Enter without reopening the active cell (fullRow=%s)',
  (fullRow) => {
    mount(undefined, fullRow);
    grid.selection.setActive({ row: 2, col: 2 });
    grid.editing.startEdit({ row: 0, col: 2 }, 'updated');
    const input = host.querySelector<HTMLInputElement>('.zg-editor-container input[data-col="2"]')!;
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    expect(data[2][2]).toBe('updated');
    expect(grid.editing.isEditing()).toBe(false);
    expect(host.querySelector('.zg-editor-container')).toBeNull();
  }
);
