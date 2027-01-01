import { Zengrid } from '../grid-core';
import type { ColumnDef } from '../../types';
import type { DataReplaceEvent } from '../../events/engine-events';
import type { SchemaDefinition } from '@zengrid/engine';

interface EmployeeRow {
  tenantId: string;
  empId: string;
  name: string;
  salary: number;
  version: number;
}

const employeeColumns: ColumnDef[] = [
  { id: 'name', field: 'name', header: 'Name', width: 140 },
  { id: 'salary', field: 'salary', header: 'Salary', width: 120 },
];

function makeContainer(): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: 600, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true });
  document.body.appendChild(el);
  return el;
}

describe('Zengrid + ZenGridEngine integration (Step 4 base plumbing)', () => {
  const containers: HTMLDivElement[] = [];

  function createHost(): HTMLDivElement {
    const el = makeContainer();
    containers.push(el);
    return el;
  }

  afterEach(() => {
    while (containers.length > 0) {
      containers.pop()?.remove();
    }
  });

  it('isolates two concurrent Zengrid instances and disposes independently', () => {
    const g1 = new Zengrid(createHost(), {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      instanceId: 'grid-one',
      getRowId: (row) => {
        if (Array.isArray(row)) return String(row[0]);
        const r = row as Record<string, unknown>;
        return [String(r.tenantId), String(r.empId)];
      },
    });
    const g2 = new Zengrid(createHost(), {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      instanceId: 'grid-two',
      getRowId: (row) => {
        if (Array.isArray(row)) return String(row[0]);
        const r = row as Record<string, unknown>;
        return [String(r.tenantId), String(r.empId)];
      },
    });

    expect(g1.engine).not.toBe(g2.engine);
    expect(g1.engine.instanceId).toBe('grid-one');
    expect(g2.engine.instanceId).toBe('grid-two');
    expect(g1.changes).not.toBe(g2.changes);

    let g1EffectRuns = 0;
    let g2EffectRuns = 0;
    g1.engine.store.effect(() => {
      void g1.signals.pendingCount.value;
      g1EffectRuns++;
    });
    g2.engine.store.effect(() => {
      void g2.signals.pendingCount.value;
      g2EffectRuns++;
    });

    g1.setData([
      ['Alice', 100],
      ['Bob', 200],
    ]);
    g2.setData([
      ['Carol', 300],
      ['Dan', 400],
    ]);

    g1.mutations.proposeCell(
      { sourceRow: 0, col: 1, value: 150 },
      { origin: 'human', actor: 'u1', autoAccept: false }
    );

    expect(g1.signals.pendingCount.value).toBe(1);
    expect(g2.signals.pendingCount.value).toBe(0);
    expect(g1.getData(0, 1)).toBe(150);
    expect(g2.getData(0, 1)).toBe(300);
    expect(g1EffectRuns).toBeGreaterThan(1);
    expect(g2EffectRuns).toBe(1);

    g1.destroy();
    expect(g1.engine.store.isDisposed).toBe(true);
    expect(g2.engine.store.isDisposed).toBe(false);

    g2.mutations.proposeCell(
      { sourceRow: 1, col: 1, value: 450 },
      { origin: 'human', actor: 'u2', autoAccept: false }
    );
    expect(g2.signals.pendingCount.value).toBe(1);
    expect(g2.getData(1, 1)).toBe(450);

    g2.destroy();
  });

  it('supports empty grid and empty array setData without warnings or errors', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const grid = new Zengrid(createHost(), {
        rowCount: 0,
        colCount: 2,
        rowHeight: 30,
        colWidth: 120,
        columns: employeeColumns,
        autoRender: false,
      });

      expect(grid.getData(0, 0)).toBeUndefined();
      expect(grid.engine.dataPlane.rowCount).toBe(0);
      expect(grid.signals.pendingCount.value).toBe(0);

      grid.setData([]);
      expect(grid.getData(0, 0)).toBeUndefined();
      expect(grid.engine.dataPlane.rowCount).toBe(0);
      expect(warnSpy).not.toHaveBeenCalled();

      grid.destroy();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('preserves staged edits across reordering by stable composite RowId on object rows', () => {
    const schema: SchemaDefinition = {
      version: 1,
      primaryKey: ['tenantId', 'empId'],
      columns: [
        { field: 'tenantId', type: 'string', constraints: { required: true } },
        { field: 'empId', type: 'string', constraints: { required: true } },
        { field: 'name', type: 'string' },
        { field: 'salary', type: 'number', constraints: { min: 0 } },
      ],
    };

    const grid = new Zengrid(createHost(), {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      schema,
      getRowId: (row) => {
        const r = row as Record<string, unknown>;
        return [String(r.tenantId), String(r.empId)];
      },
      getRowVersion: (row) => (row as Record<string, unknown>).version as number | undefined,
    });

    const initial: EmployeeRow[] = [
      { tenantId: 'acme', empId: 'E1', name: 'Alice', salary: 100, version: 1 },
      { tenantId: 'acme', empId: 'E2', name: 'Bob', salary: 200, version: 1 },
      { tenantId: 'beta', empId: 'E1', name: 'Carol', salary: 300, version: 2 },
    ];

    grid.setData(initial as unknown as unknown[][]);

    const res = grid.mutations.proposeCell(
      { sourceRow: 0, field: 'salary', value: 175 },
      { origin: 'human', actor: 'hr', autoAccept: false }
    );
    expect(res.staged).toBe(1);
    expect(grid.getData(0, 1)).toBe(175);
    expect(grid.rows.getDisplayedValue(0, 1)).toBe(175);
    expect(grid.engine.dataPlane.getVersion(['acme', 'E1'])).toBe(1);

    // Reorder rows so Alice moves from index 0 to index 2
    const reordered: EmployeeRow[] = [initial[2], initial[1], initial[0]];
    grid.setData(reordered as unknown as unknown[][]);

    expect(grid.getData(0, 0)).toBe('Carol');
    expect(grid.getData(0, 1)).toBe(300);
    expect(grid.getData(2, 0)).toBe('Alice');
    expect(grid.getData(2, 1)).toBe(175);

    // Reject restores base value immediately
    grid.mutations.rejectBatch(res.batchId, 'reviewer');
    expect(grid.getData(2, 1)).toBe(100);
    expect(grid.signals.rejectedCount.value).toBe(1);

    grid.destroy();
  });

  it('keeps effective staged edits visible across sort, filter, undo, redo, and commit', () => {
    const grid = new Zengrid(createHost(), {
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

    // Stage edit on Alice (source row 1)
    grid.mutations.proposeCell(
      { sourceRow: 1, col: 1, value: 999 },
      { origin: 'human', actor: 'editor', autoAccept: true }
    );
    expect(grid.rows.getSourceValue(1, 1)).toBe(999);
    expect(grid.signals.acceptedCount.value).toBe(1);

    // Sort descending by salary -> Alice (999) becomes display row 0
    grid.sort.apply([{ column: 1, direction: 'desc' }]);
    expect(grid.rows.getDisplayedValue(0, 0)).toBe('Alice');
    expect(grid.rows.getDisplayedValue(0, 1)).toBe(999);

    // Filter salary >= 500 -> only Alice remains visible
    grid.filter.set(1, 'greaterThanOrEqual', 500);
    expect(grid.rows.getDisplayedRowCount()).toBe(1);
    expect(grid.rows.getDisplayedValue(0, 0)).toBe('Alice');

    // Undo reverts effective value back to 100
    grid.mutations.undo();
    expect(grid.rows.getSourceValue(1, 1)).toBe(100);
    expect(grid.signals.canRedo.value).toBe(true);

    // Redo restores 999
    grid.mutations.redo();
    expect(grid.rows.getSourceValue(1, 1)).toBe(999);

    // Commit clears dirty overlay & keeps committed state tracked
    const payloads = grid.mutations.prepareCommit({ statuses: ['accepted'] });
    expect(payloads).toHaveLength(1);
    const summary = grid.mutations.applyCommit({
      succeeded: [{ rowId: 'Alice', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(summary.committedRows).toBe(1);

    grid.destroy();
  });

  it('does not eagerly index or clone all rows on setData', () => {
    const getRowId = jest.fn((row: unknown) => String((row as unknown[])[0]));
    const grid = new Zengrid(createHost(), {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      autoRender: false,
      getRowId,
    });

    const rows = Array.from({ length: 1000 }, (_, i) => [`R${i}`, i * 10]);
    grid.setData(rows);

    expect(grid.engine.dataPlane.rowCount).toBe(1000);
    expect(grid.engine.dataPlane.getStats().indexedRows).toBe(0);
    expect(getRowId).not.toHaveBeenCalled();

    // Reading a single cell with no patches still avoids indexing all rows
    expect(grid.getData(500, 1)).toBe(5000);
    expect(grid.engine.dataPlane.getStats().indexedRows).toBe(0);

    grid.destroy();
  });

  it('supports sparse remote paging without O(totalRows) allocation and survives discard/reload', () => {
    const grid = new Zengrid(createHost(), {
      rowCount: 1_000_000,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      autoRender: false,
      dataPageSize: 50,
      dataMaxPages: 4,
      getRowId: (row) => String((row as Record<string, unknown>).id),
    });

    grid.loadPage(
      2,
      [
        { id: 'u100', name: 'Page2-Row0', salary: 50000 },
        { id: 'u101', name: 'Page2-Row1', salary: 60000 },
      ],
      1_000_000
    );

    expect(grid.engine.dataPlane.rowCount).toBe(1_000_000);
    expect(grid.engine.dataPlane.getStats().indexedRows).toBe(2);
    expect(grid.getData(100, 0)).toBe('Page2-Row0');
    expect(grid.getData(100, 1)).toBe(50000);

    grid.mutations.proposeCell(
      { rowId: 'u100', field: 'salary', value: 75000 },
      { origin: 'ai', actor: 'agent', autoAccept: false }
    );
    expect(grid.getData(100, 1)).toBe(75000);

    // Discard and reload page -> staged overlay edit survives
    grid.discardPage(2);
    expect(grid.getData(100, 0)).toBeUndefined();

    grid.reloadPage(2, [
      { id: 'u100', name: 'Page2-Row0-Fresh', salary: 51000 },
      { id: 'u101', name: 'Page2-Row1-Fresh', salary: 61000 },
    ]);
    expect(grid.getData(100, 0)).toBe('Page2-Row0-Fresh');
    expect(grid.getData(100, 1)).toBe(75000);

    grid.destroy();
  });

  it('emits typed data:replace with source identity and monotonic generation', () => {
    const grid = new Zengrid(createHost(), {
      rowCount: 0,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      autoRender: false,
    });

    const events: DataReplaceEvent[] = [];
    const unsub = grid.onDataReplace((ev) => events.push(ev));

    grid.setData([['A', 1]]);
    grid.loadPage(1, [{ id: 'p1', name: 'B', salary: 2 }], 300);
    unsub();
    grid.setData([['C', 3]]);

    expect(events).toHaveLength(2);
    expect(events[0].source).toBe('setData');
    expect(events[0].rowCount).toBe(1);
    expect(events[0].generation).toBe(1);
    expect(events[1].source).toBe('loadPage');
    expect(events[1].pageIndex).toBe(1);
    expect(events[1].generation).toBe(2);

    grid.destroy();
  });

  it('completes grid-core lifecycle, unsubscribe, column state forwards, and keyboard gating', () => {
    const grid = new Zengrid(createHost(), {
      rowCount: 2,
      colCount: 2,
      rowHeight: 30,
      colWidth: 120,
      columns: employeeColumns,
      enableKeyboardNavigation: false,
      autoRender: false,
    });

    expect(grid.getPluginHost().has('keyboard')).toBe(false);

    // on() returns unsubscribe
    let clickCount = 0;
    const unsubClick = grid.on('data:load', () => {
      clickCount++;
    });
    unsubClick();
    grid.setData([['A', 1]]);
    expect(clickCount).toBe(0);

    // getColumnState / applyColumnState forwards
    expect(Array.isArray(grid.getColumnState())).toBe(true);
    expect(() => grid.applyColumnState([])).not.toThrow();

    // structural updateOptions syncs engine rowCount
    grid.updateOptions({ rowCount: 42, headerHeight: 48 });
    expect(grid.engine.dataPlane.rowCount).toBe(42);

    // destroy emits destroy event and clears listeners
    let destroyEvents = 0;
    grid.on('destroy', () => {
      destroyEvents++;
    });
    grid.destroy();
    expect(destroyEvents).toBe(1);
    grid.destroy();
    expect(destroyEvents).toBe(1);
  });
});
