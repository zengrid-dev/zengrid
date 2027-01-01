import { Zengrid, TextEditor, type ColumnDef } from '../../index';

describe('column binding across writes', () => {
  let grid: Zengrid;
  let host: HTMLElement;
  let rows: unknown[][];
  const meta = { actor: 'test', origin: 'human' } as const;
  const columns: ColumnDef[] = [
    { field: 'id', header: 'ID', editable: false },
    {
      field: 'sum',
      header: 'Sum',
      valueGetter: ({ getValue }) => Number(getValue('a')) + Number(getValue('b')),
    },
    {
      field: 'a',
      header: 'A',
      editable: true,
      editor: TextEditor,
      valueSetter: ({ data, newValue, setValue }) => {
        if (Number(newValue) < 0) return false;
        (data as unknown[])[1] = Number(newValue);
        setValue('b', Number(newValue) * 2);
        return true;
      },
    },
    { field: 'b', header: 'B', editable: true, valueParser: (p) => Number(p.newValue) },
  ];
  function mount(defs = columns) {
    host = document.createElement('div');
    Object.defineProperties(host, { clientWidth: { value: 640 }, clientHeight: { value: 320 } });
    document.body.appendChild(host);
    rows = [
      ['X', 3, 4],
      ['Y', 5, 6],
      ['Z', 2, 1],
    ];
    grid = new Zengrid(host, {
      rowCount: 0,
      colCount: defs.length,
      rowHeight: 32,
      colWidth: 110,
      columns: defs,
      getRowId: (r) => (r as string[])[0],
    });
    grid.setData(rows);
  }
  afterEach(() => {
    grid?.destroy();
    host?.remove();
  });

  it('resolves stored siblings, veto and undo with filtered, sorted rows', () => {
    mount();
    grid.sort.apply([{ column: 0, direction: 'desc' }]);
    grid.filter.set(0, 'notEquals', 'X');
    const commit = jest.fn();
    grid.on('edit:commit', commit);
    grid.editing.startEdit({ row: 0, col: 2 }, '-1');
    grid.editing.commitEdit();
    expect(commit).not.toHaveBeenCalled();
    expect(grid.mutations.canUndo()).toBe(false);
    grid.editing.startEdit({ row: 0, col: 2 }, '10');
    grid.editing.commitEdit();
    expect(rows[2]).toEqual(['Z', 10, 20]);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['Z', 30, 10, 20]);
    expect(grid.mutations.getHistory()[0].entries.map((x) => x.field)).toEqual(['a', 'b']);
    expect(commit).toHaveBeenCalledTimes(1);
    grid.undoRedo.undo();
    expect(rows[2]).toEqual(['Z', 2, 1]);
    expect(grid.rows.getDisplayedValue(0, 1)).toBe(3);
    grid.undoRedo.redo();
    expect(rows[2]).toEqual(['Z', 10, 20]);
  });

  it('skips virtual fill targets and does not grow source rows', () => {
    mount();
    const result = grid.autofill.applyToGrid({
      targets: [
        { viewRow: 1, viewCol: 1, value: 55 },
        { viewRow: 1, viewCol: 3, value: 12 },
      ],
    });
    expect(result).toMatchObject({ appliedCount: 1, skippedCount: 1 });
    expect(rows[1]).toEqual(['Y', 5, 12]);
    expect(grid.export.source().getValue(1, 1)).toBe(17);
    grid.undoRedo.undo();
    expect(rows[1]).toEqual(['Y', 5, 6]);
  });

  it('materializes the correct field for proposals and recomputes dependent DOM and export', () => {
    mount();
    const el = () => host.querySelector('.zg-cell[data-row="0"][data-col="1"]')?.textContent;
    expect(el()).toBe('7');
    grid.mutations.proposeCell({ sourceRow: 0, field: 'b', value: 8 }, meta);
    expect(grid.mutations.getHistory()[0].entries[0].previousValue).toBe(4);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['X', 11, 3, 8]);
    expect(el()).toBe('11');
    expect(grid.export.csv()).toContain('X,11,3,8');
    grid.mutations.undo();
    expect(el()).toBe('7');
  });

  it('refreshes the visible cell after a hidden column and a display move', () => {
    mount([columns[0], columns[2], columns[3]]);
    grid.sort.apply([{ column: 0, direction: 'desc' }]);
    grid.filter.set(0, 'notEquals', 'X');
    const [id, a, b] = grid.columns.getState();
    grid.columns.applyState([
      { ...id, order: 2 },
      { ...a, order: 1, visible: false },
      { ...b, order: 0 },
    ]);
    const cell = () => host.querySelector('.zg-cell[data-row="0"][data-col="0"]')?.textContent;
    expect(cell()).toBe('1');
    grid.mutations.proposeCell({ sourceRow: 2, field: 'b', value: 42 }, meta);
    expect(grid.rows.getDisplayedRow(0)).toEqual([42, 'Z']);
    expect(cell()).toBe('42');
    grid.mutations.undo();
    expect(cell()).toBe('1');
  });

  it('blocks direct writes to virtual fields without creating history', () => {
    mount();
    expect(() =>
      grid.mutations.proposeCell({ sourceRow: 0, field: 'sum', value: 0 }, meta)
    ).toThrow(/computed|calculated/i);
    expect(grid.mutations.canUndo()).toBe(false);
  });

  it('supports explicit virtual and reordered slots without relying on row width', () => {
    const bindings = [0, null, 2, 1];
    mount(columns.map((c, i) => ({ ...c, sourceIndex: bindings[i] })));
    expect(grid.rows.getDisplayedRow(0)).toEqual(['X', 7, 4, 3]);
    grid.autofill.applyToGrid({ targets: [{ viewRow: 0, viewCol: 3, value: 9 }] });
    expect(rows[0]).toEqual(['X', 9, 4]);
    grid.undoRedo.undo();
    expect(rows[0]).toEqual(['X', 3, 4]);
  });

  it('re-sorts a calculated key and updates a scoped Quick Filter on propose and undo', () => {
    mount();
    grid.sort.apply([{ column: 1, direction: 'desc' }]);
    grid.filter.setQuick('11', [1]);
    expect(grid.rows.getDisplayedRowCount()).toBe(1);
    grid.mutations.proposeCell({ sourceRow: 0, field: 'a', value: 107 }, meta);
    expect(grid.rows.getDisplayedRowCount()).toBe(2);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['X', 111, 107, 4]);
    grid.mutations.undo();
    expect(grid.rows.getDisplayedRowCount()).toBe(1);
    expect(grid.rows.getDisplayedRow(0)).toEqual(['Y', 11, 5, 6]);
  });

  it('pastes across a virtual column and restores physical slots on undo', async () => {
    const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          read: async () => [
            { types: ['text/plain'], getType: async () => ({ text: async () => 'omit\t7\t15' }) },
          ],
        },
      });
      mount([
        columns[0],
        columns[1],
        { field: 'a', header: 'A', valueParser: (p) => Number(p.newValue) },
        columns[3],
      ]);
      grid.selection.setActive({ row: 1, col: 1 });
      const paste = grid.getGridApi().getMethod('clipboard', 'paste')!;
      await paste();
      expect(rows[1]).toEqual(['Y', 7, 15]);
      expect(grid.rows.getDisplayedRow(1)).toEqual(['Y', 22, 7, 15]);
      grid.undoRedo.undo();
      expect(rows[1]).toEqual(['Y', 5, 6]);
    } finally {
      if (previous) Object.defineProperty(navigator, 'clipboard', previous);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
