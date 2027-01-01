import { Zengrid } from '../grid-core';
import type { ColumnDef } from '../../types';

const employeeColumns: ColumnDef[] = [
  { id: 'name', field: 'name', header: 'Name', width: 140 },
  { id: 'salary', field: 'salary', header: 'Salary', width: 120 },
];

function makeHost(): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: 600, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true });
  document.body.appendChild(el);
  return el;
}

function getCellText(container: HTMLElement, row: number, col: number): string | null {
  const cell = container.querySelector<HTMLElement>(
    `.zg-cell[data-row="${row}"][data-col="${col}"]`
  );
  return cell ? cell.textContent : null;
}

describe('Engine coordinates, dirty/committed reload, and DOM refresh regressions', () => {
  const hosts: HTMLDivElement[] = [];

  function host(): HTMLDivElement {
    const el = makeHost();
    hosts.push(el);
    return el;
  }

  afterEach(() => {
    while (hosts.length > 0) hosts.pop()?.remove();
  });

  it('does not let committed values shadow fresh data on versioned reload', () => {
    const el = host();
    const grid = new Zengrid(el, {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      getRowId: (row) => String((row as Record<string, unknown>).id),
      getRowVersion: (row) => (row as Record<string, unknown>).version as number,
    });

    grid.setData([{ id: 'E1', name: 'Alice', salary: 100, version: 1 }] as unknown as unknown[][]);
    grid.mutations.proposeCell(
      { sourceRow: 0, field: 'salary', value: 150 },
      { origin: 'human', actor: 'u1', autoAccept: true }
    );
    expect(grid.getData(0, 1)).toBe(150);

    grid.mutations.prepareCommit({ statuses: ['accepted'] });
    const summary = grid.mutations.applyCommit({
      succeeded: [{ rowId: 'E1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(summary.committedRows).toBe(1);
    expect(grid.getData(0, 1)).toBe(150);

    // Reload fresh server row with newer version 3 and salary 250
    grid.setData([{ id: 'E1', name: 'Alice', salary: 250, version: 3 }] as unknown as unknown[][]);
    expect(grid.getData(0, 1)).toBe(250);
    expect(grid.rows.getDisplayedValue(0, 1)).toBe(250);
    expect(getCellText(el, 0, 1)).toBe('250');

    grid.destroy();
  });

  it('does not let committed values shadow fresh unversioned data on reloadPage', () => {
    const el = host();
    const grid = new Zengrid(el, {
      rowCount: 10,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      dataPageSize: 5,
      getRowId: (row) => String((row as Record<string, unknown>).id),
    });

    grid.loadPage(0, [{ id: 'u1', name: 'Alice', salary: 100 }], 10);
    grid.mutations.proposeCell(
      { rowId: 'u1', field: 'salary', value: 150 },
      { origin: 'human', actor: 'u1', autoAccept: true }
    );
    grid.mutations.prepareCommit({ statuses: ['accepted'] });
    grid.mutations.applyCommit({
      succeeded: [{ rowId: 'u1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(grid.getData(0, 1)).toBe(150);

    // Unversioned reloadPage brings fresh salary 300
    grid.reloadPage(0, [{ id: 'u1', name: 'Alice', salary: 300 }]);
    expect(grid.getData(0, 1)).toBe(300);
    expect(getCellText(el, 0, 1)).toBe('300');

    grid.destroy();
  });

  it('preserves pending edits across same-ID reloadPage', () => {
    const el = host();
    const grid = new Zengrid(el, {
      rowCount: 10,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      dataPageSize: 5,
      getRowId: (row) => String((row as Record<string, unknown>).id),
    });

    grid.loadPage(0, [{ id: 'u1', name: 'Alice', salary: 100 }], 10);
    grid.mutations.proposeCell(
      { rowId: 'u1', field: 'salary', value: 175 },
      { origin: 'human', actor: 'u1', autoAccept: false }
    );

    grid.reloadPage(0, [{ id: 'u1', name: 'Alice Fresh', salary: 120 }]);
    expect(grid.getData(0, 0)).toBe('Alice Fresh');
    expect(grid.getData(0, 1)).toBe(175);
    expect(getCellText(el, 0, 0)).toBe('Alice Fresh');
    expect(getCellText(el, 0, 1)).toBe('175');

    grid.destroy();
  });

  it('clears positional edits when replacing with an unrelated dataset without stable RowId', () => {
    const el = host();
    const grid = new Zengrid(el, {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
    });

    grid.setData([
      ['Alice', 100],
      ['Bob', 200],
    ]);
    grid.mutations.proposeCell(
      { sourceRow: 0, col: 1, value: 999 },
      { origin: 'human', actor: 'u1', autoAccept: false }
    );
    expect(grid.getData(0, 1)).toBe(999);

    // Replace with completely unrelated array dataset (positional identity)
    grid.setData([
      ['Zara', 50],
      ['Yuri', 60],
    ]);
    expect(grid.signals.pendingCount.value).toBe(0);
    expect(grid.getData(0, 0)).toBe('Zara');
    expect(grid.getData(0, 1)).toBe(50);
    expect(getCellText(el, 0, 1)).toBe('50');

    grid.destroy();
  });

  it('updates real DOM cells on direct engine.acceptBatch and engine.rejectBatch', () => {
    const el = host();
    const grid = new Zengrid(el, {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      getRowId: (row) => String((row as unknown[])[0]),
    });

    grid.setData([
      ['Charlie', 300],
      ['Alice', 100],
      ['Bob', 200],
    ]);
    // Sort ascending by name -> Alice (source 1) is displayed at view row 0
    grid.sort.apply([{ column: 0, direction: 'asc' }]);
    grid.refresh();
    expect(getCellText(el, 0, 0)).toBe('Alice');
    expect(getCellText(el, 0, 1)).toBe('100');

    const res = grid.mutations.proposeCell(
      { sourceRow: 1, col: 1, value: 999 },
      { origin: 'ai', actor: 'bot', autoAccept: false }
    );
    expect(getCellText(el, 0, 1)).toBe('999');

    // Direct engine.rejectBatch must repaint real DOM cell back to 100
    grid.engine.rejectBatch(res.batchId, 'reviewer');
    expect(getCellText(el, 0, 1)).toBe('100');

    // Direct engine.acceptBatch must repaint real DOM cell back to 999
    grid.engine.acceptBatch(res.batchId, 'reviewer');
    expect(getCellText(el, 0, 1)).toBe('999');

    grid.destroy();
  });

  it('avoids repeated O(N) view.indexOf scans in mutation-contract and rows-api', () => {
    const el = host();
    const grid = new Zengrid(el, {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      autoRender: false,
      getRowId: (row) => String((row as unknown[])[0]),
    });

    const data = Array.from({ length: 200 }, (_, i) => [`R${String(i).padStart(3, '0')}`, 200 - i]);
    grid.setData(data);
    grid.sort.apply([{ column: 1, direction: 'asc' }]);

    const view = grid.getStore().get('rows.viewIndices') as number[];
    expect(Array.isArray(view)).toBe(true);
    const spy = jest.spyOn(view, 'indexOf');

    try {
      for (let s = 0; s < 50; s++) {
        expect(grid.mutations.coords.sourceToViewRow(s)).toBe(199 - s);
        expect(grid.rows.toDisplayedIndex(s)).toBe(199 - s);
      }
      expect(spy).toHaveBeenCalledTimes(0);
    } finally {
      spy.mockRestore();
    }

    // Re-filter -> map invalidates cleanly
    grid.filter.set(1, 'greaterThan', 150);
    expect(grid.rows.toDisplayedIndex(0)).toBeGreaterThanOrEqual(0);
    expect(grid.rows.toDisplayedIndex(199)).toBe(-1);

    grid.destroy();
  });
});
