/**
 * ColumnModel user-supplied id tests
 *
 * ColumnDef.id is documented as "auto-generated if not provided", so a
 * user-supplied id must be honored (and state snapshots must match by it),
 * with `col-${index}` only as the fallback.
 */

import { ColumnModel } from '../../../src/features/columns/column-model';
import { applyColumnState, getColumnState } from '../../../src/plugins/column/grid-state';
import type { ColumnDef } from '../../../src/types/column';

function defs(...fields: string[]): ColumnDef[] {
  return fields.map((field) => ({ field, header: field }));
}

describe('ColumnModel column ids', () => {
  it('honors a user-supplied id', () => {
    const model = new ColumnModel([
      { id: 'name-col', field: 'name', header: 'Name' },
      { field: 'score', header: 'Score' },
    ]);

    expect(model.getColumn('name-col')).toBeDefined();
    expect(model.getColumn('name-col')!.field).toBe('name');
    // Omitted ids still fall back to the positional id.
    expect(model.getColumn('col-1')).toBeDefined();
    expect(model.getColumn('col-1')!.field).toBe('score');
    expect(model.getColumnByField('name')!.id).toBe('name-col');
  });

  it('keeps ids unique when a user id collides with an auto-generated one', () => {
    const model = new ColumnModel([
      { id: 'col-1', field: 'a', header: 'A' },
      ...defs('b'),
    ]);

    const a = model.getColumnByField('a')!;
    const b = model.getColumnByField('b')!;
    expect(a.id).toBe('col-1');
    expect(b.id).not.toBe('col-1');
    expect(model.getCount()).toBe(2);
    // Both columns remain independently addressable.
    model.setWidth(a.id, 150);
    model.setWidth(b.id, 250);
    expect(model.getWidth(a.id)).toBe(150);
    expect(model.getWidth(b.id)).toBe(250);
  });

  it('keeps ids unique when two columns supply the same id', () => {
    const model = new ColumnModel([
      { id: 'dup', field: 'a', header: 'A' },
      { id: 'dup', field: 'b', header: 'B' },
    ]);

    expect(model.getCount()).toBe(2);
    expect(model.getColumnByField('a')!.id).toBe('dup');
    expect(model.getColumnByField('b')!.id).not.toBe('dup');
  });

  it('matches state snapshots by user-supplied id', () => {
    const model = new ColumnModel([
      { id: 'name-col', field: 'name', header: 'Name' },
      { field: 'score', header: 'Score' },
    ]);

    applyColumnState(model, [{ id: 'name-col', field: 'name', width: 222, visible: true, order: 0 }]);

    expect(model.getWidth('name-col')).toBe(222);
    const snapshot = getColumnState(model);
    expect(snapshot.find((s) => s.id === 'name-col')).toBeDefined();
  });
});
