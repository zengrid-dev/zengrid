import { applyCellWrite } from '../apply-cell-write';
import type { ColumnDef } from '../../../types';

const cols = (defs: Partial<ColumnDef>[]) => defs as ColumnDef[];

describe('applyCellWrite', () => {
  it('writes positionally when the column has no valueSetter', () => {
    const rowData = ['Acme', 'Lead', 100];
    const columns = cols([{ field: 'name' }, { field: 'role' }, { field: 'revenue' }]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 0,
      column: columns[0],
      value: 'Globex',
      columns,
      oldValue: 'Acme',
      row: 0,
    });

    expect(rowData[0]).toBe('Globex');
    expect(mode).toBe('cell');
  });

  it('hands the save to valueSetter and passes newValue/oldValue/field/data', () => {
    const rowData = ['Acme', 'Lead', 100];
    let seen: any = null;
    const columns = cols([
      { field: 'name', valueSetter: (p) => { seen = p; rowData[0] = String(p.newValue).trim(); } },
      { field: 'role' },
      { field: 'revenue' },
    ]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 0,
      column: columns[0],
      value: '  Globex  ',
      columns,
      oldValue: 'Acme',
      row: 3,
    });

    expect(rowData[0]).toBe('Globex');
    expect(mode).toBe('cell'); // only the edited column was touched
    expect(seen).toMatchObject({ row: 3, field: 'name', newValue: '  Globex  ', oldValue: 'Acme' });
    expect(seen.data).toBe(rowData);
  });

  it('reports refresh when valueSetter writes a sibling column via setValue', () => {
    const rowData = ['Acme', 'Lead', 12000, 0];
    const columns = cols([
      { field: 'name' },
      { field: 'role' },
      {
        field: 'revenue',
        // saving annual revenue also derives the monthly mrr sibling
        valueSetter: ({ newValue, setValue }) => {
          setValue('revenue', newValue);
          setValue('mrr', Math.round(Number(newValue) / 12));
        },
      },
      { field: 'mrr' },
    ]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 2,
      column: columns[2],
      value: 24000,
      columns,
      oldValue: 12000,
      row: 0,
    });

    expect(rowData[2]).toBe(24000);
    expect(rowData[3]).toBe(2000); // sibling written
    expect(mode).toBe('refresh');
  });

  it('reports refresh when valueSetter mutates a sibling through params.data directly', () => {
    const rowData = ['Acme', 'Lead', 12000, 0];
    const columns = cols([
      { field: 'name' },
      { field: 'role' },
      {
        field: 'revenue',
        // editing revenue also derives the mrr sibling — written straight onto
        // the row data, not through the setValue helper
        valueSetter: ({ newValue, data }: any) => {
          data[2] = newValue;
          data[3] = Math.round(Number(newValue) / 12);
        },
      },
      { field: 'mrr' },
    ]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 2,
      column: columns[2],
      value: 24000,
      columns,
      oldValue: 12000,
      row: 0,
    });

    expect(rowData[2]).toBe(24000);
    expect(rowData[3]).toBe(2000); // sibling mutated via params.data
    expect(mode).toBe('refresh'); // sibling cells must repaint
  });

  it('returns cell when the valueSetter only writes the edited field via params.data', () => {
    const rowData = ['Acme', 'Lead', 100];
    const columns = cols([
      {
        field: 'name',
        valueSetter: ({ newValue, data }: any) => {
          data[0] = String(newValue).trim();
        },
      },
      { field: 'role' },
    ]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 0,
      column: columns[0],
      value: '  Globex  ',
      columns,
      oldValue: 'Acme',
      row: 0,
    });

    expect(rowData[0]).toBe('Globex');
    expect(mode).toBe('cell');
  });

  it('returns skip (no repaint) when valueSetter returns false', () => {
    const rowData = ['Acme', 'Lead', 100];
    const columns = cols([
      { field: 'name', valueSetter: () => false },
      { field: 'role' },
    ]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 0,
      column: columns[0],
      value: 'ignored',
      columns,
      oldValue: 'Acme',
      row: 0,
    });

    expect(rowData[0]).toBe('Acme'); // untouched
    expect(mode).toBe('skip');
  });

  it('ignores setValue for an unknown field', () => {
    const rowData = ['Acme', 'Lead'];
    const columns = cols([
      { field: 'name', valueSetter: ({ setValue }) => { setValue('nope', 'x'); } },
      { field: 'role' },
    ]);

    const mode = applyCellWrite({
      rowData,
      dataCol: 0,
      column: columns[0],
      value: 'v',
      columns,
      oldValue: 'Acme',
      row: 0,
    });

    expect(rowData).toEqual(['Acme', 'Lead']); // nothing written
    expect(mode).toBe('cell'); // no sibling touched
  });
});
