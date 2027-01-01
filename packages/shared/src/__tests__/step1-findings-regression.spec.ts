import {
  DisjointSet,
  RTree,
  BitSet,
  SparseBitSet,
  compareSemantic,
  semanticEquals,
  canonicalKey,
  DependencyGraph,
  ColumnStore,
} from '../index';
import { debounce } from '../utils/timing';
import { bulkLoadSTR } from '../data-structures/rtree/rtree-bulk-load';

describe('Step 1 Open Findings Regressions', () => {
  describe('(1) DisjointSet: NaN termination, key aliasing, equivalent object removal', () => {
    it('does not alias raw string "B1;" with boolean true (or "N;"/"U;"/"1")', () => {
      const ds = new DisjointSet<unknown>();
      ds.makeSet(true);
      ds.makeSet('B1;');
      ds.makeSet(null);
      ds.makeSet('N;');
      ds.makeSet(undefined);
      ds.makeSet('U;');
      ds.makeSet(1);
      ds.makeSet('1');

      expect(ds.size).toBe(8);
      expect(ds.numSets).toBe(8);
      expect(ds.connected(true, 'B1;')).toBe(false);
      expect(ds.connected(null, 'N;')).toBe(false);
      expect(ds.connected(undefined, 'U;')).toBe(false);
      expect(ds.connected(1, '1')).toBe(false);
    });

    it('handles NaN without hanging under default equality and strict === equality', () => {
      const dsDefault = new DisjointSet<number>();
      dsDefault.makeSet(NaN);
      dsDefault.makeSet(1);
      expect(dsDefault.has(NaN)).toBe(true);
      expect(Number.isNaN(dsDefault.find(NaN) as number)).toBe(true);
      expect(dsDefault.union(NaN, 1)).toBe(true);
      expect(dsDefault.connected(NaN, 1)).toBe(true);
      expect(dsDefault.getSetSize(NaN)).toBe(2);
      expect(dsDefault.remove(NaN)).toBe(true);
      expect(dsDefault.has(NaN)).toBe(false);
      expect(dsDefault.getSetSize(1)).toBe(1);

      const dsStrict = new DisjointSet<number>({ equalityFn: (a, b) => a === b });
      dsStrict.makeSet(NaN);
      expect(Number.isNaN(dsStrict.find(NaN) as number)).toBe(true);
      expect(dsStrict.remove(NaN)).toBe(true);
      expect(dsStrict.isEmpty).toBe(true);
    });

    it('preserves root invariants when removing an equivalent (non-identical) root object', () => {
      type Item = { id: number };
      const ds = new DisjointSet<Item>();
      const a = { id: 1 };
      const b = { id: 2 };
      const c = { id: 3 };
      ds.makeSet(a);
      ds.makeSet(b);
      ds.makeSet(c);
      ds.union(a, b);
      ds.union(a, c);

      const root = ds.find(a)!;
      const equivalentCopy: Item = { id: root.id };
      expect(equivalentCopy).not.toBe(root);

      expect(ds.remove(equivalentCopy)).toBe(true);
      expect(ds.has(root)).toBe(false);
      expect(ds.has(equivalentCopy)).toBe(false);
      expect(ds.size).toBe(2);
      expect(ds.numSets).toBe(1);

      const remaining = [a, b, c].filter((x) => x.id !== root.id);
      expect(ds.connected(remaining[0], remaining[1])).toBe(true);
      expect(ds.getSetSize(remaining[0])).toBe(2);
      expect(ds.getSets().size).toBe(1);
    });
  });

  describe('(2) RTree.rebuild & unsafe bounds/configs', () => {
    it('rejects maxEntries < 2 in RTree and bulkLoadSTR (prevents nontermination)', () => {
      expect(() => new RTree({ maxEntries: 1 })).toThrow(RangeError);
      expect(() => new RTree({ maxEntries: 0 })).toThrow(RangeError);
      expect(() => new RTree({ maxEntries: -3 })).toThrow(RangeError);
      expect(() => new RTree({ maxEntries: 2.5 })).toThrow(RangeError);
      expect(() => new RTree({ maxEntries: 4, minEntries: 3 })).toThrow(RangeError);
      expect(() => new RTree({ maxEntries: 4, minEntries: 0 })).toThrow(RangeError);

      expect(() =>
        bulkLoadSTR(
          [
            { rect: { minX: 0, minY: 0, maxX: 1, maxY: 1 }, data: 'a' },
            { rect: { minX: 2, minY: 2, maxX: 3, maxY: 3 }, data: 'b' },
          ],
          1
        )
      ).toThrow(RangeError);
    });

    it('clamps default minEntries for small valid maxEntries (2 and 3) and rebuilds safely', () => {
      for (const maxEntries of [2, 3]) {
        const rt = new RTree<number>({ maxEntries });
        for (let i = 0; i < 20; i++) {
          rt.insert({ minX: i, minY: i, maxX: i + 1, maxY: i + 1 }, i);
        }
        rt.rebuild();
        expect(rt.getStats().size).toBe(20);
        expect(rt.search({ minX: 5, minY: 5, maxX: 7, maxY: 7 }).map((r) => r.data).sort((a, b) => a - b)).toEqual([
          4, 5, 6, 7,
        ]);
      }
    });

    it('rejects NaN, infinite, and inverted rectangles on insert/search/nearest', () => {
      const rt = new RTree<string>();
      expect(() => rt.insert({ minX: NaN, minY: 0, maxX: 1, maxY: 1 }, 'x')).toThrow(RangeError);
      expect(() => rt.insert({ minX: 0, minY: 0, maxX: Infinity, maxY: 1 }, 'x')).toThrow(RangeError);
      expect(() => rt.insert({ minX: 5, minY: 0, maxX: 2, maxY: 1 }, 'x')).toThrow(RangeError);
      expect(() => rt.search({ minX: 0, minY: 10, maxX: 1, maxY: 5 })).toThrow(RangeError);
      expect(() => rt.nearest(NaN, 0)).toThrow(RangeError);
      expect(() => rt.nearest(0, 0, 1, NaN)).toThrow(RangeError);
      expect(rt.nearest(0, 0, 1, -1)).toEqual([]);
      // Unbounded search rectangle with finite ordering remains valid
      rt.insert({ minX: 1, minY: 2, maxX: 3, maxY: 4 }, 'ok');
      expect(rt.search({ minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity })).toHaveLength(1);
    });

    it('returns defensive copy of bounds from getStats()', () => {
      const rt = new RTree<string>();
      rt.insert({ minX: 1, minY: 2, maxX: 3, maxY: 4 }, 'a');
      const stats = rt.getStats();
      stats.bounds!.minX = -999;
      expect(rt.getStats().bounds).toEqual({ minX: 1, minY: 2, maxX: 3, maxY: 4 });
    });
  });

  describe('(3) SparseBitSet & BitSet high-index correctness', () => {
    it('SparseBitSet does not alias 0 and 2**32 and preserves safe indices', () => {
      const s = new SparseBitSet();
      const idx32 = 2 ** 32;
      const maxSafe = Number.MAX_SAFE_INTEGER;
      s.set(0);
      expect(s.get(idx32)).toBe(false);
      s.set(idx32);
      s.set(maxSafe);
      expect(s.get(0)).toBe(true);
      expect(s.get(idx32)).toBe(true);
      expect(s.get(maxSafe)).toBe(true);
      expect(s.pageCount).toBe(3);
      expect(s.popCount()).toBe(3);
      expect(s.toArray()).toEqual([0, idx32, maxSafe]);

      s.clear(idx32);
      expect(s.get(0)).toBe(true);
      expect(s.get(idx32)).toBe(false);
      expect(s.pageCount).toBe(2);

      expect(() => s.set(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
      expect(() => s.get(Infinity)).toThrow(RangeError);
      expect(() => s.clear(-1)).toThrow(RangeError);
      expect(() => s.toggle(1.5)).toThrow(RangeError);
    });

    it('BitSet guards non-safe sizes/indices and avoids negative iteration base at 2**31', () => {
      expect(() => new BitSet(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
      expect(() => new BitSet(-1)).toThrow(RangeError);
      const small = new BitSet(8);
      expect(() => small.resize(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);

      // Real 2**31 + 32 BitSet (demand-paged virtual memory, ~160ms) proves positive indices in forEachSetBit
      const highBs = new BitSet(2 ** 31 + 32);
      highBs.set(0);
      highBs.set(2 ** 31);
      highBs.set(2 ** 31 + 31);
      expect(highBs.toArray()).toEqual([0, 2 ** 31, 2 ** 31 + 31]);
      expect(highBs.get(2 ** 31)).toBe(true);
      expect(highBs.get(2 ** 31 + 1)).toBe(false);

      // Verify word lookup does not wrap at 2**32 without allocating 512MB
      const bs = new BitSet(64);
      const wrapWordIdx = 2 ** 27; // word index for bit 2**32
      (bs as any).words = {
        length: wrapWordIdx + 1,
        byteLength: (wrapWordIdx + 1) * 4,
        0: 0x00000001, // bit 0
        [wrapWordIdx]: 0x00000005, // bits 2**32 and 2**32 + 2
      };
      (bs as any).bitLength = 2 ** 32 + 32;

      expect(bs.get(0)).toBe(true);
      expect(bs.get(2 ** 32)).toBe(true);
      expect(bs.get(2 ** 32 + 1)).toBe(false);
      expect(bs.get(2 ** 32 + 2)).toBe(true);
    });
  });

  describe('(4) Semantic comparator, semanticEquals, and canonicalKey', () => {
    it('nulls-equal does not compare null to non-null as 0 and preserves transitivity', () => {
      const opts = { nullPolicy: 'nulls-equal' as const };
      expect(compareSemantic(null, null, opts)).toBe(0);
      expect(compareSemantic(null, undefined, opts)).toBe(0);
      expect(compareSemantic(null, 1, opts)).not.toBe(0);
      expect(compareSemantic(null, 'a', opts)).not.toBe(0);
      // Antisymmetry: cmp(a, b) === -cmp(b, a)
      expect(compareSemantic(null, 1, opts)).toBe(-compareSemantic(1, null, opts));
      // Sorting stability / transitivity check
      const sorted = [3, null, 1, undefined, 2, NaN].sort((a, b) => compareSemantic(a, b, opts));
      expect(sorted.slice(0, 3)).toEqual([1, 2, 3]);
    });

    it('semanticEquals distinguishes Date/{}, []/{}, Map, Set, RegExp, and typed arrays', () => {
      expect(semanticEquals(new Date(1), {})).toBe(false);
      expect(semanticEquals([], {})).toBe(false);
      expect(semanticEquals(new Map(), new Set())).toBe(false);
      expect(semanticEquals(new Map(), {})).toBe(false);
      expect(semanticEquals(new Set(), {})).toBe(false);
      expect(semanticEquals(/a/, /b/)).toBe(false);
      expect(semanticEquals(/a/, {})).toBe(false);
      expect(semanticEquals(/a/i, /a/i)).toBe(true);

      expect(semanticEquals(new Map([['a', 1]]), new Map([['b', 2]]))).toBe(false);
      expect(semanticEquals(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false);
      expect(
        semanticEquals(
          new Map([
            ['a', 1],
            ['b', 2],
          ]),
          new Map([
            ['b', 2],
            ['a', 1],
          ])
        )
      ).toBe(true);
      expect(
        semanticEquals(
          new Map([[{ k: 'FOO' }, 1.00001]]),
          new Map([[{ k: 'foo' }, 1.00002]]),
          { caseInsensitive: true, epsilon: 1e-4 }
        )
      ).toBe(true);

      expect(semanticEquals(new Set([1]), new Set([2]))).toBe(false);
      expect(semanticEquals(new Set([1, 2]), new Set([2, 1]))).toBe(true);
      expect(semanticEquals(new Set(['A', 'b']), new Set(['a', 'B']), { caseInsensitive: true })).toBe(true);

      expect(semanticEquals(new Int32Array([1]), new Float64Array([1]))).toBe(false);
      expect(semanticEquals(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
      expect(semanticEquals(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);

      class Custom {
        constructor(public x: number) {}
      }
      expect(semanticEquals(new Custom(1), new Custom(1))).toBe(false);
    });

    it('canonicalKey encodes built-in value types distinctly and rejects unsupported exotic objects', () => {
      const distinct = [
        {},
        /a/,
        /b/,
        /a/i,
        new Uint8Array([1]),
        new Int32Array([1]),
        new Float64Array([1]),
        new ArrayBuffer(1),
        { '0': 1 },
      ];
      expect(new Set(distinct.map((v) => canonicalKey(v))).size).toBe(distinct.length);

      class Box {
        value = 1;
      }
      expect(() => canonicalKey(new Box())).toThrow(TypeError);
      expect(() => canonicalKey(new WeakMap())).toThrow(TypeError);
      expect(() => canonicalKey(new WeakSet())).toThrow(TypeError);
      expect(() => canonicalKey(new Error('boom'))).toThrow(TypeError);
      expect(() => canonicalKey(Promise.resolve(1))).toThrow(TypeError);
      expect(() => canonicalKey(new URL('https://example.com'))).toThrow(TypeError);
      expect(() => canonicalKey({ [Symbol('k')]: 1 })).toThrow(TypeError);
      expect(() => canonicalKey(new Number(1))).toThrow(TypeError);
      expect(() => canonicalKey(() => 1)).toThrow(TypeError);
    });
  });

  describe('(5) DependencyGraph.getCalculationOrder correctness & O(V+E) complexity', () => {
    it('returns exact topological order for overlapping changed nodes in a single linear pass', () => {
      const n = 500;
      const g = new DependencyGraph();
      for (let i = 1; i < n; i++) {
        g.addDependency(i, i - 1);
      }
      const changed = Array.from({ length: n }, (_, i) => i);

      const dependentsMap = (g as unknown as { dependents: Map<number, Set<number>> }).dependents;
      const getSpy = jest.spyOn(dependentsMap, 'get');
      const order = g.getCalculationOrder(changed);
      const calls = getSpy.mock.calls.length;
      getSpy.mockRestore();

      expect(order).toEqual(changed);
      // Quadratic code calls dependents.get ~ n*(n+1)/2 = 125,250 times; O(V+E) calls <= 3*n = 1,500
      expect(calls).toBeLessThanOrEqual(3 * n);
    });
  });

  describe('(6) debounce maxWait < wait and ColumnStore infinite float aggregation', () => {
    it('debounce respects maxWait when maxWait < wait', () => {
      jest.useFakeTimers();
      try {
        const fn = jest.fn();
        const debounced = debounce(fn, 200, { maxWait: 50 });

        debounced('first');
        jest.advanceTimersByTime(49);
        expect(fn).not.toHaveBeenCalled();

        jest.advanceTimersByTime(1); // t = 50 === maxWait (< wait 200)
        expect(fn).toHaveBeenCalledTimes(1);
        expect(fn).toHaveBeenCalledWith('first');

        // Also test post-invoke call within maxWait window
        jest.advanceTimersByTime(10); // t = 60
        debounced('second');
        jest.advanceTimersByTime(40); // t = 100 === lastInvokeTime + maxWait
        expect(fn).toHaveBeenCalledTimes(2);
        expect(fn).toHaveBeenCalledWith('second');

        debounced.cancel();
      } finally {
        jest.useRealTimers();
      }
    });

    it('ColumnStore handles Infinity, -Infinity, mixed infinities, and float overflow in sum/avg', () => {
      const store = new ColumnStore({
        rowCount: 3,
        columns: [{ name: 'f', type: 'float64' }],
      });

      store.setColumn('f', [Infinity, 1, 2]);
      expect(store.aggregate('f', 'sum').value).toBe(Infinity);
      expect(store.aggregate('f', 'avg').value).toBe(Infinity);

      store.setColumn('f', [1, -Infinity, -2]);
      expect(store.aggregate('f', 'sum').value).toBe(-Infinity);
      expect(store.aggregate('f', 'avg').value).toBe(-Infinity);

      store.setColumn('f', [Infinity, -Infinity, 1]);
      expect(Number.isNaN(store.aggregate('f', 'sum').value)).toBe(true);
      expect(Number.isNaN(store.aggregate('f', 'avg').value)).toBe(true);

      store.setColumn('f', [1e308, 1e308, 0]);
      expect(store.aggregate('f', 'sum').value).toBe(Infinity);

      store.setColumn('f', [-1e308, -1e308, 0]);
      expect(store.aggregate('f', 'sum').value).toBe(-Infinity);

      store.setColumn('f', [1e16, 1, -1e16]);
      expect(store.aggregate('f', 'sum').value).toBe(1);
    });
  });
});
