import { Zengrid, type ColumnDef } from '../../index';

const id: ColumnDef = { field: 'id', header: 'ID', sourceIndex: 0 };
const name: ColumnDef = { id: 'label', field: 'name', header: 'Name', sourceIndex: 1 };
const score: ColumnDef = { field: 'score', header: 'Score', sourceIndex: 2 };
const extra: ColumnDef = {
  field: 'extra',
  header: 'Extra',
  sourceIndex: null,
  valueGetter: () => 'x',
};
let host: HTMLDivElement;
let grid: Zengrid;

beforeEach(() => {
  host = document.createElement('div');
  Object.defineProperties(host, { clientWidth: { value: 640 }, clientHeight: { value: 340 } });
  document.body.appendChild(host);
  grid = new Zengrid(host, {
    rowCount: 0,
    colCount: 3,
    rowHeight: 32,
    colWidth: 120,
    columns: [id, name, score],
  });
  grid.setData([
    ['A', 'Blue', 100],
    ['B', 'Red', 300],
    ['C', 'Blue', 200],
    ['D', 'Blue', 0],
  ]);
  grid.sort.apply([{ column: 2, direction: 'desc' }]);
  grid.filter.set(2, 'greaterThan', 0);
  grid.filter.setQuick('blue', [1]);
  expect(grid.getStore().get('rows.viewIndices')).toEqual([2, 0]);
});

afterEach(() => {
  grid.destroy();
  host.remove();
  jest.restoreAllMocks();
});

it('rebinds scoped search, models and sort by field or explicit ID after inserting a getter', () => {
  grid.updateOptions({ columns: [id, extra, { ...name, field: 'renamed' }, score] });
  expect(grid.filter.getQuick()).toEqual({ query: 'blue', columns: [2] });
  expect(grid.sort.getState()).toEqual([{ column: 3, direction: 'desc' }]);
  expect(grid.filter.getState()[0].column).toBe(3);
  expect(grid.getStore().get('rows.viewIndices')).toEqual([2, 0]);
});

it('removes missing fields and clears a scoped query that has no remaining targets', () => {
  grid.updateOptions({ columns: [id, extra] });
  expect(grid.filter.getQuick()).toEqual({ query: '', columns: null });
  expect(grid.filter.getState()).toEqual([]);
  expect(grid.sort.getState()).toEqual([]);
  expect(grid.getStore().get('rows.viewIndices')).toEqual([0, 1, 2, 3]);
});

it('keeps a surviving quick target and prunes only removed children of a nested predicate', () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  grid.filter.setFieldState({
    root: {
      logic: 'OR',
      conditions: [{ field: 'score', operator: 'gt', value: 100 }],
      groups: [
        {
          logic: 'AND',
          conditions: [
            { field: 'id', operator: 'eq', value: 'A' },
            { field: 'name', operator: 'eq', value: 'Blue' },
          ],
        },
      ],
    },
    activeFields: ['id', 'name', 'score'],
    timestamp: 0,
  });
  grid.filter.setQuick('blue', [0, 1]);
  grid.updateOptions({ columns: [score, { ...name, field: 'renamed' }] });
  expect(grid.filter.getQuick()).toEqual({ query: 'blue', columns: [1] });
  expect(grid.filter.getFieldState()?.activeFields.sort()).toEqual(['renamed', 'score']);
  expect(grid.getStore().get('rows.viewIndices')).toEqual([2, 0, 3]);
});

it('resizes the rendered search result immediately when data replacement adds the first match', () => {
  const target = '.zg-cell[data-row="0"][data-col="1"]';
  grid.filter.setQuick('violet', [1]);
  grid.getStore().flushEffects();
  expect(host.querySelector(target)).toBeNull();
  grid.setData([
    ['E', 'Violet', 40],
    ['F', 'Blue', 50],
  ]);
  expect(host.querySelector(target)?.textContent).toBe('Violet');
  grid.setData([
    ['E', 'Green', 40],
    ['F', 'Blue', 50],
  ]);
  expect(host.querySelector(target)).toBeNull();
});

it('agrees with a full scan across 160 seeded draft, search, and order changes', () => {
  let seed = 781;
  const random = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * max);
  };
  let direction: 'asc' | 'desc' = 'desc';
  let query = 'blue';
  const names = ['Red', 'Green', 'Blue', 'Blueberry', null];
  const meta = { origin: 'human', actor: 'test' } as const;
  for (let step = 0; step < 160; step++) {
    const choice = random(8);
    if (choice === 0) {
      direction = direction === 'desc' ? 'asc' : 'desc';
      grid.sort.apply([{ column: 2, direction }]);
    } else if (choice === 1) {
      query = ['blue', 'R', 'e', 'berry', ''][random(5)];
      grid.filter.setQuick(query, [1]);
    } else if (choice === 2) grid.mutations.undo();
    else if (choice === 3) grid.mutations.redo();
    else {
      const sourceRow = random(4);
      const col = random(2) + 1;
      const value = col === 1 ? names[random(names.length)] : random(4) - 1;
      const { batchId } = grid.mutations.proposeCell({ sourceRow, col, value }, meta);
      if (choice === 4) grid.mutations.rejectBatch(batchId);
    }

    const expected = [0, 1, 2, 3]
      .map((i) => ({
        i,
        score: Number(grid.rows.getSourceValue(i, 2)),
        name: String(grid.rows.getSourceValue(i, 1) ?? '').toLowerCase(),
      }))
      .filter((r) => r.score > 0 && r.name.includes(query.toLowerCase()))
      .sort((a, b) => (direction === 'asc' ? a.score - b.score : b.score - a.score))
      .map((r) => r.i);
    expect({ step, rows: grid.getStore().get('rows.viewIndices') }).toEqual({
      step,
      rows: expected,
    });
  }
});
