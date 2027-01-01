import { ZenGridEngine } from '@zengrid/engine';
import type { ColumnDef } from '../../types';
import { ColumnBindings } from './column-bindings';
import { EngineDataAccessor } from './engine-data-accessor';

describe('ColumnBindings', () => {
  const id = { field: 'id', header: 'ID' };
  const count = { field: 'count', header: 'Count' };
  const total: ColumnDef = {
    field: 'total',
    header: 'Total',
    sourceIndex: null,
    valueGetter: ({ getValue }) => Number(getValue('count')) * 2,
  };

  it.each([-1, 0.5, NaN, Infinity, 2 ** 32 - 1])('rejects invalid slot %p', (sourceIndex) => {
    expect(() => new ColumnBindings([{ ...id, sourceIndex }])).toThrow(RangeError);
  });

  it('rejects ambiguous bindings and missing expressions', () => {
    expect(
      () =>
        new ColumnBindings([
          { ...id, sourceIndex: 1 },
          { ...count, sourceIndex: 1 },
        ])
    ).toThrow(/duplicate/i);
    expect(() => new ColumnBindings([{ ...id, sourceIndex: null }])).toThrow(/valueGetter/);
  });

  it('reserves explicit slots before placing the remaining fields in definition order', () => {
    const bindings = new ColumnBindings([id, total, { ...count, sourceIndex: 0 }]);
    expect([0, 1, 2].map((i) => bindings.slot(i))).toEqual([1, null, 0]);
    expect([0, 1, 2].map((i) => bindings.column(i))).toEqual([2, 0, undefined]);
  });

  it('evaluates a chain against named object fields, ignoring array offsets', () => {
    const engine = new ZenGridEngine();
    try {
      const accessor = new EngineDataAccessor({
        engine,
        columns: [
          { ...count, sourceIndex: 7 },
          total,
          {
            field: 'triple',
            header: 'Triple',
            sourceIndex: null,
            valueGetter: ({ getValue }) => Number(getValue('total')) + Number(getValue('count')),
          },
        ],
      });
      accessor.setSourceRows([{ count: 4 }]);
      expect(accessor.getValue(0, 'triple')).toBe(12);
      expect(accessor.getValue(1, 'triple')).toBeUndefined();
      expect(accessor.toDataRow(0)).toEqual({ count: 4 });
    } finally {
      engine.dispose();
    }
  });

  it('clears the evaluation stack after an error and preserves the old layout on invalid input', () => {
    const engine = new ZenGridEngine();
    try {
      const accessor = new EngineDataAccessor({
        engine,
        columns: [
          count,
          {
            ...total,
            valueGetter: ({ row, getValue }) => (row === 0 ? getValue('total') : getValue('count')),
          },
        ],
      });
      accessor.setSourceRows([[1], [2]]);
      expect(() => accessor.getValue(0, 1)).toThrow(/circular/i);
      expect(() => accessor.setColumns([{ ...id, sourceIndex: -1 }])).toThrow();
      expect(accessor.getValue(1, 1)).toBe(2);
      expect(accessor.toDataRow(0)).toEqual({ count: 1 });
    } finally {
      engine.dispose();
    }
  });
});
