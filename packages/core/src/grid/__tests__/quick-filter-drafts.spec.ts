import { TextEditor, Zengrid } from '../../index';

const meta = { origin: 'human', actor: 'test' } as const;
let container: HTMLDivElement;
let grid: Zengrid;

function sources(): number[] {
  return Array.from({ length: grid.rows.getDisplayedRowCount() }, (_, i) =>
    grid.rows.toSourceIndex(i)
  );
}

beforeEach(() => {
  container = document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 640 }, clientHeight: { value: 320 } });
  document.body.appendChild(container);
  grid = new Zengrid(container, {
    rowCount: 0,
    colCount: 3,
    rowHeight: 32,
    colWidth: 120,
    getRowId: (row) => String((row as unknown[])[0]),
    columns: [
      { field: 'id', header: 'ID' },
      { field: 'name', header: 'Name', editable: true, editor: TextEditor },
      { field: 'score', header: 'Score' },
    ],
  });
  grid.setData([
    ['A', 'Blue', 100],
    ['B', 'Red', 300],
    ['C', 'Blue', 200],
    ['D', 'Blue', 0],
  ]);
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  grid.filter.set(2, 'greaterThan', 0);
});

afterEach(() => {
  grid.destroy();
  container.remove();
});

it('finds an accepted value on first search and drops the underlying value', () => {
  grid.mutations.proposeCell({ sourceRow: 0, col: 2, value: 999 }, { ...meta, autoAccept: true });
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  grid.filter.set(2, 'equals', 999);
  expect(sources()).toEqual([0]);
  grid.filter.clear();
  grid.filter.setQuick('999', [2]);
  expect(sources()).toEqual([0]);
  grid.filter.setQuick('100', [2]);
  expect(sources()).toEqual([]);
});

it('updates an active query for pending, rejected, reaccepted, undone and redone drafts', () => {
  grid.filter.setQuick(' blue ', [1]);
  expect(sources()).toEqual([2, 0]);
  const result = grid.mutations.proposeCell({ sourceRow: 1, field: 'name', value: 'BLUE' }, meta);
  expect(sources()).toEqual([1, 2, 0]);
  grid.mutations.rejectBatch(result.batchId);
  expect(sources()).toEqual([2, 0]);
  grid.mutations.acceptBatch(result.batchId);
  expect(sources()).toEqual([1, 2, 0]);
  grid.mutations.undo();
  expect(sources()).toEqual([2, 0]);
  grid.mutations.redo();
  expect(sources()).toEqual([1, 2, 0]);
});

it('updates structured membership when a cached row is edited outside the search scope', () => {
  grid.filter.setQuick('blue', [1]);
  expect(sources()).toEqual([2, 0]);
  grid.mutations.proposeCell({ sourceRow: 2, col: 2, value: 0 }, meta);
  expect(sources()).toEqual([0]);
  grid.mutations.undo();
  expect(sources()).toEqual([2, 0]);
});

it('follows changes to the sort applied after searching and a reordered data replacement', () => {
  grid.filter.setQuick('blue');
  grid.sort.apply([{ column: 2, direction: 'asc' }]);
  expect(sources()).toEqual([0, 2]);
  grid.sort.clear();
  expect(sources()).toEqual([0, 2]);
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  expect(sources()).toEqual([2, 0]);
  grid.setData([
    ['A', 'BLUE', 10],
    ['C', 'Blue', 50],
    ['B', 'Red', 0],
  ]);
  expect(sources()).toEqual([1, 0]);
});

it('resets the search cache after a replacement, including newly inserted rows', () => {
  grid.filter.setQuick('red');
  grid.setData([
    ['C', 'BLUE', 10],
    ['B', 'Red', 50],
    ['D', 'Red', 90],
    ['A', 'Blue', 0],
    ['E', 'Red', 100],
  ]);
  expect(sources()).toEqual([4, 2, 1]);
});

it('recalculates matching source rows when restoring a branch', () => {
  grid.filter.setQuick('blue');
  const branch = grid.engine.createBranch('what-if');
  grid.engine.checkoutBranch(branch.id);
  grid.mutations.proposeCell({ sourceRow: 0, col: 1, value: 'red' }, meta);
  expect(sources()).toEqual([2]);
  grid.engine.checkoutBranch('main');
  expect(sources()).toEqual([2, 0]);
  grid.engine.checkoutBranch(branch.id);
  expect(sources()).toEqual([2]);
});

it('uses the final caller array during interactive undo and redo', () => {
  grid.filter.setQuick('blue');
  expect(sources()).toEqual([2, 0]);
  grid.editing.startEdit({ row: 0, col: 1 }, 'Pink');
  grid.editing.commitEdit();
  expect(grid.rows.getSourceValue(2, 1)).toBe('Pink');
  expect(sources()).toEqual([0]);
  grid.undoRedo.undo();
  expect(grid.rows.getSourceValue(2, 1)).toBe('Blue');
  expect(sources()).toEqual([2, 0]);
  grid.undoRedo.redo();
  expect(sources()).toEqual([0]);
});

it('uses the correct rank for a matching row whose sort key changes in a draft', () => {
  grid.filter.setQuick('blue', [1]);
  grid.mutations.proposeCell({ sourceRow: 0, field: 'score', value: 555 }, meta);
  expect(sources()).toEqual([0, 2]);
  grid.mutations.undo();
  expect(sources()).toEqual([2, 0]);
});

it('resizes the live viewport when a draft adds the only matching row', () => {
  grid.filter.setQuick('purple', [1]);
  grid.getStore().flushEffects();
  expect(sources()).toEqual([]);
  grid.mutations.proposeCell({ sourceRow: 1, col: 1, value: 'Purple' }, meta);
  const target = '.zg-cell[data-row="0"][data-col="1"]';
  expect(container.querySelector(target)?.textContent).toBe('Purple');
  grid.mutations.undo();
  expect(container.querySelector(target)).toBeNull();
});

it('replays undo and redo against the current physical slot of a moved field', () => {
  grid.filter.setQuick('blue', [1]);
  grid.editing.startEdit({ row: 0, col: 1 }, 'Pink');
  grid.editing.commitEdit();
  expect(sources()).toEqual([0]);
  grid.updateOptions({
    columns: [
      { field: 'id', header: 'ID', sourceIndex: 0 },
      { field: 'score', header: 'Score', sourceIndex: 1 },
      { field: 'name', header: 'Name', sourceIndex: 2 },
    ],
  });
  const data = [
    ['C', 200, 'Pink'],
    ['A', 100, 'Blue'],
  ];
  grid.setData(data);
  expect(sources()).toEqual([1]);
  grid.undoRedo.undo();
  expect(data[0]).toEqual(['C', 200, 'Blue']);
  expect(sources()).toEqual([0, 1]);
  grid.undoRedo.redo();
  expect(data[0]).toEqual(['C', 200, 'Pink']);
  expect(sources()).toEqual([1]);
});

it('skips removed fields when replaying array writes and never overwrites a replacement field', () => {
  grid.filter.setQuick('blue', [1]);
  grid.editing.startEdit({ row: 0, col: 1 }, 'Pink');
  grid.editing.commitEdit();
  grid.updateOptions({
    columns: [
      { field: 'id', header: 'ID', sourceIndex: 0 },
      { field: 'score', header: 'Score', sourceIndex: 1 },
    ],
  });
  const data = [
    ['C', 200],
    ['A', 100],
  ];
  grid.setData(data);
  grid.undoRedo.undo();
  expect(data[0]).toEqual(['C', 200]);
  grid.undoRedo.redo();
  expect(data[0]).toEqual(['C', 200]);
});

it('replays by field across full-width and compact rows with an inserted computed column', () => {
  const computed = { field: 'extra', header: 'Extra', valueGetter: () => 'computed' };
  const fields = [
    { field: 'name', header: 'Name', editable: true, editor: TextEditor },
    { field: 'score', header: 'Score' },
  ];
  const id = { field: 'id', header: 'ID' };
  grid.updateOptions({ columns: [id, computed, ...fields] });
  grid.setData([
    ['C', 'raw', 'Blue', 200],
    ['A', 'raw', 'Blue', 100],
  ]);
  grid.filter.setQuick('blue', [2]);
  grid.editing.startEdit({ row: 0, col: 2 }, 'Pink');
  grid.editing.commitEdit();
  expect(sources()).toEqual([1]);

  const compact = [
    ['A', 'Blue', 100],
    ['C', 'Pink', 200],
  ];
  grid.setData(compact);
  grid.updateOptions({ columns: [id, computed, { ...computed, field: 'another' }, ...fields] });
  expect(grid.filter.getQuick().columns).toEqual([3]);
  grid.undoRedo.undo();
  expect(compact[1]).toEqual(['C', 'Blue', 200]);
  expect(sources()).toEqual([1, 0]);
  grid.undoRedo.redo();
  expect(compact[1]).toEqual(['C', 'Pink', 200]);
  expect(sources()).toEqual([0]);
});
