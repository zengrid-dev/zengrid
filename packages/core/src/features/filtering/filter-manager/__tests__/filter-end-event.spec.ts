import { EventEmitter } from '../../../../events/event-emitter';
import type { GridEvents } from '../../../../events/grid-events';
import { FilterManager } from '../index';

describe('FilterManager filter:end resultCount contract', () => {
  const rows = [
    ['Alice', 10],
    ['Bob', 25],
    ['Cara', 30],
    ['Dan', 5],
  ];

  it('reports matched row count from options.rowCount instead of active filter count', async () => {
    const events = new EventEmitter<GridEvents>();
    const ended: Array<{ resultCount: number }> = [];
    events.on('filter:end', (payload) => ended.push(payload));

    const mgr = new FilterManager({
      colCount: 2,
      rowCount: rows.length,
      events,
      getValue: (row, col) => rows[row]?.[col],
      columnNames: ['name', 'score'],
    });

    await mgr.applyFilter([
      {
        column: 1,
        conditions: [{ operator: 'greaterThan', value: 15 }],
      },
    ]);

    expect(ended).toHaveLength(1);
    expect(ended[0].resultCount).toBe(2);
  });

  it('uses explicit rowCount argument to applyFilter when provided', async () => {
    const events = new EventEmitter<GridEvents>();
    const ended: Array<{ resultCount: number }> = [];
    events.on('filter:end', (payload) => ended.push(payload));

    const mgr = new FilterManager({
      colCount: 2,
      events,
      getValue: (row, col) => rows[row]?.[col],
      columnNames: ['name', 'score'],
    });

    await mgr.applyFilter(
      [
        {
          column: 1,
          conditions: [{ operator: 'greaterThan', value: 15 }],
        },
      ],
      rows.length
    );

    expect(ended).toHaveLength(1);
    expect(ended[0].resultCount).toBe(2);
  });
});
