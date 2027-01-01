import {
  buildGridOptions,
  DEFAULT_COL_WIDTH,
  DEFAULT_ROW_HEIGHT,
  snapshotSyncOptions,
} from './options';
import type { ColumnDef } from '@zengrid/core';

const COLUMNS: ColumnDef[] = [
  { field: 'a', header: 'A' },
  { field: 'b', header: 'B' },
];

describe('buildGridOptions', () => {
  it('falls back to defaults and derived counts when neither props nor options specify them', () => {
    const opts = buildGridOptions({
      data: [
        [1, 2, 3],
        [4, 5, 6],
      ],
    });
    expect(opts.rowCount).toBe(2);
    expect(opts.colCount).toBe(3);
    expect(opts.rowHeight).toBe(DEFAULT_ROW_HEIGHT);
    expect(opts.colWidth).toBe(DEFAULT_COL_WIDTH);
  });

  it('preserves options.{rowCount,colCount,rowHeight,colWidth} instead of overwriting with defaults', () => {
    const opts = buildGridOptions({
      options: {
        rowCount: 1000,
        colCount: 12,
        rowHeight: 42,
        colWidth: 160,
      },
      data: [[1, 2]],
      columns: COLUMNS,
    });
    expect(opts.rowCount).toBe(1000);
    expect(opts.colCount).toBe(12);
    expect(opts.rowHeight).toBe(42);
    expect(opts.colWidth).toBe(160);
  });

  it('lets explicit props override options.{rowCount,colCount,rowHeight,colWidth}', () => {
    const opts = buildGridOptions({
      options: {
        rowCount: 1000,
        colCount: 12,
        rowHeight: 42,
        colWidth: 160,
      },
      rowCount: 25,
      colCount: 4,
      rowHeight: 36,
      colWidth: 120,
    });
    expect(opts.rowCount).toBe(25);
    expect(opts.colCount).toBe(4);
    expect(opts.rowHeight).toBe(36);
    expect(opts.colWidth).toBe(120);
  });

  it('preserves explicit zero values over defaults and options', () => {
    const opts = buildGridOptions({
      options: { rowCount: 50, colCount: 5 },
      rowCount: 0,
      colCount: 0,
    });
    expect(opts.rowCount).toBe(0);
    expect(opts.colCount).toBe(0);
  });

  it('excludes columns from snapshotSyncOptions while keeping other option values', () => {
    const snap = snapshotSyncOptions({
      columns: COLUMNS,
      options: { rowHeight: 48, colWidth: 140 },
    });
    expect('columns' in snap).toBe(false);
    expect(snap.rowHeight).toBe(48);
    expect(snap.colWidth).toBe(140);
  });
});
