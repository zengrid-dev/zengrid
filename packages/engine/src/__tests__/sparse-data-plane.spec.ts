import { SparseDataPlane } from '../index';

describe('SparseDataPlane', () => {
  it('supports primitive and composite RowIds without collisions', () => {
    const plane = new SparseDataPlane<{ k: readonly (string | number)[]; v: string }>({
      pageSize: 4,
      maxPages: 4,
      getRowId: (row) => row.k,
    });
    plane.setRow(0, { k: ['a;b', 'c'], v: 'first' });
    plane.setRow(1, { k: ['a', 'b;c'], v: 'second' });
    plane.setRow(2, { k: [1], v: 'num' });
    plane.setRow(3, { k: ['1'], v: 'str' });

    expect(plane.getValue(['a;b', 'c'], 'v')).toBe('first');
    expect(plane.getValue(['a', 'b;c'], 'v')).toBe('second');
    expect(plane.getValue([1], 'v')).toBe('num');
    expect(plane.getValue(['1'], 'v')).toBe('str');
  });

  it('allocates zero dense arrays for large logical row counts', () => {
    const plane = new SparseDataPlane<{ id: number; name: string }>({
      pageSize: 100,
      maxPages: 4,
      rowCount: 10_000_000,
    });
    plane.setRow(9_999_999, { id: 9_999_999, name: 'tail' });
    expect(plane.rowCount).toBe(10_000_000);
    expect([...plane.loadedIndices()]).toEqual([9_999_999]);
    expect(plane.getStats().cachedPages).toBe(1);
    expect(plane.getValue(9_999_999, 'name')).toBe('tail');
    expect(plane.getRowAt(5_000_000)).toBeUndefined();
  });

  it('evicts clean LRU pages, preserves pinned pages, and handles discard/reload', () => {
    const evictedPages: number[] = [];
    const plane = new SparseDataPlane<{ id: string; val: number }>({
      pageSize: 2,
      maxPages: 2,
      onEvictPage: (pageIndex) => evictedPages.push(pageIndex),
    });

    plane.setPage(0, [{ id: 'p0-0', val: 1 }, { id: 'p0-1', val: 2 }]);
    plane.pinPage(0); // protect page 0
    plane.setPage(1, [{ id: 'p1-0', val: 3 }, { id: 'p1-1', val: 4 }]);
    plane.setPage(2, [{ id: 'p2-0', val: 5 }, { id: 'p2-1', val: 6 }]);
    plane.setPage(3, [{ id: 'p3-0', val: 7 }, { id: 'p3-1', val: 8 }]);

    expect(plane.hasRow('p0-0')).toBe(true); // pinned survived eviction
    expect(evictedPages).toContain(1);
    expect(plane.hasRow('p1-0')).toBe(false);

    plane.reloadPage(0, [{ id: 'p0-0', val: 99 }, { id: 'p0-1', val: 100 }]);
    expect(plane.getValue('p0-0', 'val')).toBe(99);
    plane.discardPage(0);
    expect(plane.hasRow('p0-0')).toBe(false);
    expect([...plane.loadedIndices()]).toEqual([6, 7]);
  });
});
