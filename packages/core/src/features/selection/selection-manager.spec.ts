import { SelectionManager } from './selection-manager';

describe('SelectionManager', () => {
  it('returns selected rows in ascending order regardless of insertion order', () => {
    const mgr = new SelectionManager({ mode: 'multiple' });

    mgr.selectRows(3, 4);
    mgr.selectRows(0, 1, true);

    expect(mgr.getSelectedRows()).toEqual([0, 1, 3, 4]);
  });

  it('returns selected columns in ascending order regardless of insertion order', () => {
    const mgr = new SelectionManager({ mode: 'multiple' });

    mgr.selectColumns(3, 4);
    mgr.selectColumns(1, 1, true);

    expect(mgr.getSelectedColumns()).toEqual([1, 3, 4]);
  });

  it('normalizes reversed ranges before sorting', () => {
    const mgr = new SelectionManager({ mode: 'multiple' });

    mgr.selectRows(5, 2);

    expect(mgr.getSelectedRows()).toEqual([2, 3, 4, 5]);
  });

  it('ignores cell/range selections in the row/column accessors', () => {
    const mgr = new SelectionManager({ mode: 'multiple' });

    mgr.selectCell(2, 2);
    mgr.selectRange(0, 0, 3, 3, true);

    expect(mgr.getSelectedRows()).toEqual([]);
    expect(mgr.getSelectedColumns()).toEqual([]);
  });
});
