import {
  bfs,
  bfsShortestPath,
  nodesAtDistance,
  connectedComponent,
  allConnectedComponents,
  dfs,
  dfsPath,
  hasCycle,
  stronglyConnectedComponents,
  BitSet,
  SparseBitSet,
  PagedChunkStore,
  BloomFilter,
  canonicalKey,
  encodeCompositeKey,
  compareSemantic,
  semanticEquals,
  createSemanticComparator,
  isNullLike,
  DisjointSet,
  RTree,
  ColumnStore,
  detectSequence,
  generateSequence,
  autofill,
  delay,
  timeout,
} from '../index';

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Step 1 Coverage & Seeded Property Invariants', () => {
  describe('Graph algorithms (bfs & dfs)', () => {
    it('covers bfs/dfs traversal callbacks, cycles, disconnected components, and edge cases', () => {
      const g = new Map<string, Set<string>>([
        ['a', new Set(['b', 'c'])],
        ['b', new Set(['d', 'a'])],
        ['c', new Set(['d'])],
        ['d', new Set()],
        ['x', new Set(['y'])],
        ['y', new Set(['x'])],
      ]);

      const bfsVisits: Array<[string, number]> = [];
      expect(bfs(g, 'a', { maxDepth: 1, onVisit: (n, l) => bfsVisits.push([n, l]) })).toEqual(['a', 'b', 'c']);
      expect(bfsVisits).toEqual([
        ['a', 0],
        ['b', 1],
        ['c', 1],
      ]);
      expect(bfsShortestPath(g, 'a', 'z')).toEqual({ path: [], cost: Infinity, found: false });
      expect(nodesAtDistance(g, 'a', -1)).toEqual([]);
      expect(nodesAtDistance(g, 'a', 2)).toEqual(['d']);
      expect(connectedComponent(g, 'x').sort()).toEqual(['x', 'y']);
      expect(allConnectedComponents(g).length).toBe(2);

      const backEdges: Array<[string, string]> = [];
      const backtracked: string[] = [];
      const dfsVisits: string[] = [];
      dfs(g, 'a', {
        onVisit: (n) => dfsVisits.push(n),
        onBackEdge: (u, v) => backEdges.push([u, v]),
        onBacktrack: (n) => backtracked.push(n),
      });
      expect(dfsVisits.sort()).toEqual(['a', 'b', 'c', 'd']);
      expect(backEdges).toEqual([['b', 'a']]);
      expect(backtracked).toHaveLength(4);

      expect(dfsPath(g, 'a', 'a')).toEqual(['a']);
      expect(dfsPath(g, 'a', 'd')[0]).toBe('a');
      expect(dfsPath(g, 'a', 'd').slice(-1)[0]).toBe('d');
      expect(dfsPath(g, 'a', 'z')).toEqual([]);

      expect(hasCycle(g)).toBe(true);
      const dag = new Map<string, Set<string>>([
        ['a', new Set(['b'])],
        ['b', new Set(['c'])],
        ['c', new Set()],
      ]);
      expect(hasCycle(dag)).toBe(false);
      const sccs = stronglyConnectedComponents(g).map((c) => c.sort());
      expect(sccs).toContainEqual(['a', 'b']);
      expect(sccs).toContainEqual(['x', 'y']);
    });
  });

  describe('BitSet, SparseBitSet & PagedChunkStore branch coverage', () => {
    it('covers BitSet setValue, toggle, clearAll, fillAll, hasAny, clone, resize grow/shrink, errors', () => {
      const bs = new BitSet(10);
      bs.setValue(3, true);
      expect(bs.get(3)).toBe(true);
      bs.setValue(3, false);
      expect(bs.hasAny()).toBe(false);
      expect(bs.toggle(5)).toBe(true);
      expect(bs.toggle(5)).toBe(false);
      bs.fillAll();
      expect(bs.popCount()).toBe(10);
      expect(bs.hasAny()).toBe(true);
      const clone = bs.clone();
      expect(clone.toArray()).toEqual(bs.toArray());
      bs.resize(70);
      expect(bs.length).toBe(70);
      bs.resize(4);
      expect(bs.popCount()).toBe(4);
      bs.clearAll();
      expect(bs.popCount()).toBe(0);
      expect(() => bs.get(10)).toThrow(RangeError);
    });

    it('covers SparseBitSet setValue, toggle, clearAll, missing page clear', () => {
      const s = new SparseBitSet();
      s.clear(5000);
      s.setValue(10, true);
      expect(s.get(10)).toBe(true);
      expect(s.toggle(10)).toBe(false);
      expect(s.toggle(10)).toBe(true);
      s.setValue(10, false);
      expect(s.hasAny()).toBe(false);
      s.set(20);
      s.clearAll();
      expect(s.pageCount).toBe(0);
    });

    it('covers PagedChunkStore has, delete, getPage, setPage, unpinPage, clear, and error guards', () => {
      expect(() => new PagedChunkStore({ pageSize: 0 })).toThrow(RangeError);
      expect(() => new PagedChunkStore({ maxPages: 0 })).toThrow(RangeError);
      const store = new PagedChunkStore<string>({ pageSize: 4, maxPages: 2 });
      expect(store.has(0)).toBe(false);
      expect(store.delete(0)).toBe(false);
      store.setPage(1, ['a', 'b'], 1);
      expect(store.getPage(1)).toEqual([undefined, 'a', 'b', undefined]);
      expect(store.has(5)).toBe(true);
      expect(store.delete(5)).toBe(true);
      expect(store.has(5)).toBe(false);
      expect(() => store.setPage(0, ['a', 'b', 'c'], 3)).toThrow(RangeError);
      store.pinPage(1);
      store.pinPage(1); // idempotent
      store.pinPage(2); // uncached pin
      store.unpinPage(1);
      store.unpinPage(99); // no-op
      expect(store.getRange(4, 4)).toEqual([]);
      expect(store.getRange(0, 8)).toHaveLength(8);
      store.clear();
      expect(store.getStats().cachedPages).toBe(0);
    });
  });

  describe('Semantic comparators & canonicalKey exhaustive branches', () => {
    it('covers locale, calendar-day, invalid dates, NaN, booleans, bigints, strings, objects, cycles', () => {
      expect(isNullLike('  ', { treatEmptyStringAsNull: true, trimStrings: true })).toBe(true);
      expect(isNullLike(NaN, { treatNaNAsNull: false })).toBe(false);

      const cmp = createSemanticComparator({ locale: 'en', caseInsensitive: true, trimStrings: true });
      expect(cmp('  B ', 'a')).toBeGreaterThan(0);
      expect(compareSemantic(true, false)).toBe(1);
      expect(compareSemantic(2n, 1n)).toBe(1);
      expect(compareSemantic(NaN, 1, { treatNaNAsNull: false })).toBe(1);
      expect(compareSemantic(1, NaN, { treatNaNAsNull: false })).toBe(-1);
      expect(compareSemantic(NaN, 1, { treatNaNAsNull: false, nullPolicy: 'nulls-first' })).toBe(-1);
      expect(compareSemantic(new Date(NaN), new Date(NaN))).toBe(0);
      expect(compareSemantic(new Date(NaN), new Date(1))).toBe(1);
      expect(compareSemantic(new Date(1), new Date(NaN))).toBe(-1);
      expect(compareSemantic(new Date('2026-01-01T10:00Z'), new Date('2026-01-01T20:00Z'), { dateMode: 'calendar-day' })).toBe(0);
      expect(compareSemantic(new Date(NaN), new Date('2026-01-01'), { dateMode: 'calendar-day' })).toBe(1);
      expect(compareSemantic(new Date('2026-01-01'), new Date(NaN), { dateMode: 'calendar-day' })).toBe(-1);
      expect(compareSemantic(new Date(NaN), new Date(NaN), { dateMode: 'calendar-day' })).toBe(0);
      expect(compareSemantic({ a: 1 }, { b: 2 })).toBe(0);
      expect(compareSemantic(new Date('2026-01-01T00:00:00Z'), '2026-01-02T00:00:00Z', { dateMode: 'calendar-day' })).toBe(-1);
      expect(compareSemantic(new Date('2026-01-01T00:00:00Z'), 'invalid', { dateMode: 'calendar-day' })).toBe(-1);

      expect(semanticEquals(new Date(NaN), new Date(NaN))).toBe(true);
      expect(semanticEquals(new Date(1), 'x', { dateMode: 'calendar-day' })).toBe(false);
      expect(semanticEquals(new ArrayBuffer(2), new ArrayBuffer(2))).toBe(true);
      expect(semanticEquals(new ArrayBuffer(2), new ArrayBuffer(3))).toBe(false);
      expect(semanticEquals(new ArrayBuffer(2), {})).toBe(false);
      expect(semanticEquals(Object.create(null), {})).toBe(true);
      expect(semanticEquals({ a: 1 }, { b: 1 })).toBe(false);
      expect(semanticEquals({ a: 1 }, { a: 1, b: 2 })).toBe(false);

      const cycA: Record<string, unknown> = {};
      cycA.self = cycA;
      const cycB: Record<string, unknown> = {};
      cycB.self = cycB;
      expect(semanticEquals(cycA, cycB)).toBe(true);

      const m1 = new Map([[{ k: 1 }, 'v']]);
      const m2 = new Map([[{ k: 2 }, 'v']]);
      expect(semanticEquals(m1, m2)).toBe(false);

      const keys = [
        canonicalKey(new Map([['a', 1], ['b', 2]])),
        canonicalKey(new Map([['b', 2], ['a', 1]])),
      ];
      expect(keys[0]).toBe(keys[1]);
      expect(canonicalKey(new Set([2, 1]))).toBe(canonicalKey(new Set([1, 2])));
      expect(canonicalKey(Object.create(null))).toBe(canonicalKey({}));
      expect(encodeCompositeKey([1, '2'])).not.toBe(encodeCompositeKey(['1', 2]));
    });
  });

  describe('BloomFilter, SequenceDetector, Timing async edge cases', () => {
    it('covers BloomFilter clear, byteLength, getFalsePositiveRate, and invalid constructor args', () => {
      expect(() => new BloomFilter(0)).toThrow(RangeError);
      expect(() => new BloomFilter(10, 0)).toThrow(RangeError);
      const bf = new BloomFilter(128, 3);
      bf.add('hello');
      expect(bf.contains('hello')).toBe(true);
      expect(bf.byteLength).toBe(16);
      expect(bf.getFalsePositiveRate(0)).toBe(0);
      expect(bf.getFalsePositiveRate(10)).toBeGreaterThan(0);
      bf.clear();
      expect(bf.contains('hello')).toBe(false);
      expect(BloomFilter.optimalHashCount(0, 10)).toBe(1);
    });

    it('covers sequence detector constant, geometric, invalid, text fallback, and autofill branches', () => {
      expect(detectSequence([1]).type).toBe('none');
      expect(detectSequence([5, 5, 5]).type).toBe('constant');
      expect(detectSequence([2, 4, 8]).type).toBe('geometric');
      expect(detectSequence([0, 0, 1]).type).toBe('none');
      expect(detectSequence(['a1', 'b2']).type).toBe('none');
      expect(detectSequence(['a1', 'a2', 'a10']).type).toBe('none');
      expect(generateSequence({ type: 'geometric', ratio: 2, confidence: 1 }, 3, 3)).toEqual([3, 6, 12]);
      expect(generateSequence({ type: 'text', step: 1, confidence: 1 }, 'no-digits', 2)).toEqual([
        'no-digits',
        'no-digits',
      ]);
      expect(generateSequence({ type: 'constant', confidence: 1 }, 'x', 0)).toEqual([]);
      expect(autofill([], 3)).toEqual([]);
      expect(autofill([1, 2, 3], 2)).toEqual([1, 2]);
      expect(autofill(['foo', 'bar'], 5)).toEqual(['foo', 'bar', 'foo', 'bar', 'foo']);
    });

    it('covers delay/timeout already-aborted and resolve paths', async () => {
      const ac = new AbortController();
      ac.abort(new Error('already'));
      await expect(delay(10, ac.signal)).rejects.toThrow('already');
      await expect(timeout(10, 't', ac.signal)).rejects.toThrow('already');
      await expect(delay(1)).resolves.toBeUndefined();
      const ac2 = new AbortController();
      const p = delay(5000, ac2.signal);
      ac2.abort();
      await expect(p).rejects.toThrow();
    });
  });

  describe('ColumnStore, RTree & DisjointSet invariants + property tests', () => {
    it('covers ColumnStore null-masked infinite float aggregation and error branches', () => {
      const s = new ColumnStore({
        rowCount: 3,
        columns: [
          { name: 'f', type: 'float64', defaultValue: null },
          { name: 'b', type: 'boolean' },
          { name: 's', type: 'string' },
        ],
      });
      expect(s.getColumn('f')).toEqual([null, null, null]);
      s.setColumn('f', [Infinity, null, 2]);
      expect(s.aggregate('f', 'sum')).toEqual({ operation: 'sum', column: 'f', value: Infinity, count: 2 });
      expect(s.aggregate('f', 'avg')).toEqual({ operation: 'avg', column: 'f', value: Infinity, count: 2 });
      s.setColumn('f', [Infinity, null, -Infinity]);
      expect(Number.isNaN(s.aggregate('f', 'sum').value)).toBe(true);
      expect(() => s.aggregate('f', 'median' as any)).toThrow('Unknown aggregation');
      expect(() => s.aggregate('missing', 'sum')).toThrow('does not exist');
      expect(() => s.addColumn({ name: 'bad', type: 'date' as any })).toThrow('Unknown column type');
      s.setColumn('s', ['x', null, 'y']);
      s.setColumn('b', [true, false, null]);
      expect(s.getRow(0)).toEqual({ f: Infinity, b: true, s: 'x' });
    });

    it('passes randomized RTree oracle with maxEntries=2 (insert, remove, searchAtPoint, nearest, rebuild)', () => {
      const rng = makeRng(0x20260401);
      const rt = new RTree<number>({ maxEntries: 2 });
      const items: Array<{ rect: { minX: number; minY: number; maxX: number; maxY: number }; data: number }> = [];

      expect(rt.isEmpty()).toBe(true);
      expect(rt.getStats().bounds).toBeNull();
      expect(rt.nearest(0, 0, 0)).toEqual([]);

      for (let i = 0; i < 80; i++) {
        const x = Math.floor(rng() * 100);
        const y = Math.floor(rng() * 100);
        const rect = { minX: x, minY: y, maxX: x + Math.floor(rng() * 10), maxY: y + Math.floor(rng() * 10) };
        rt.insert(rect, i);
        items.push({ rect, data: i });
      }
      expect(rt.all().length).toBe(80);
      expect(rt.remove({ minX: 999, minY: 999, maxX: 1000, maxY: 1000 })).toBe(false);

      for (let i = 0; i < 30; i++) {
        const idx = Math.floor(rng() * items.length);
        const [removed] = items.splice(idx, 1);
        expect(rt.remove(removed.rect, removed.data)).toBe(true);
      }
      expect(rt.getStats().size).toBe(items.length);
      rt.rebuild();
      expect(rt.getStats().size).toBe(items.length);

      for (let q = 0; q < 20; q++) {
        const px = Math.floor(rng() * 100);
        const py = Math.floor(rng() * 100);
        const got = rt.searchAtPoint(px, py).map((r) => r.data).sort((a, b) => a - b);
        const exp = items
          .filter((it) => it.rect.minX <= px && px <= it.rect.maxX && it.rect.minY <= py && py <= it.rect.maxY)
          .map((it) => it.data)
          .sort((a, b) => a - b);
        expect(got).toEqual(exp);
      }
      expect(rt.nearest(50, 50, 5, 1000).length).toBeLessThanOrEqual(5);
      rt.clear();
      expect(rt.isEmpty()).toBe(true);
    });

    it('passes randomized DisjointSet property oracle with mixed primitives, NaN, and fresh equivalent objects', () => {
      const rng = makeRng(0xbadc0de);
      const universe: Array<() => unknown> = [
        () => NaN,
        () => true,
        () => 'B1;',
        () => null,
        () => 'N;',
        () => undefined,
        () => 'U;',
        () => 1,
        () => '1',
        () => ({ id: 1 }),
        () => ({ id: 2 }),
        () => ({ id: 3 }),
        () => ({ id: 4 }),
      ];
      const ds = new DisjointSet<unknown>();
      const groups: Set<number>[] = [];
      const findG = (idx: number) => groups.findIndex((g) => g.has(idx));

      for (let step = 0; step < 500; step++) {
        const i = Math.floor(rng() * universe.length);
        const j = Math.floor(rng() * universe.length);
        const op = rng();
        if (op < 0.35) {
          ds.makeSet(universe[i]());
          if (findG(i) === -1) groups.push(new Set([i]));
        } else if (op < 0.7) {
          const ok = ds.union(universe[i](), universe[j]());
          const gi = findG(i);
          const gj = findG(j);
          const exp = gi !== -1 && gj !== -1 && gi !== gj;
          expect(ok).toBe(exp);
          if (exp) {
            for (const v of groups[gj]) groups[gi].add(v);
            groups.splice(gj, 1);
          }
        } else if (op < 0.85) {
          const ok = ds.remove(universe[i]());
          const gi = findG(i);
          expect(ok).toBe(gi !== -1);
          if (gi !== -1) {
            groups[gi].delete(i);
            if (groups[gi].size === 0) groups.splice(gi, 1);
          }
        } else {
          const gi = findG(i);
          const gj = findG(j);
          expect(ds.connected(universe[i](), universe[j]())).toBe(gi !== -1 && gi === gj);
          expect(ds.getSetSize(universe[i]())).toBe(gi === -1 ? 0 : groups[gi].size);
        }
        expect(ds.numSets).toBe(groups.length);
        expect(ds.getSets().size).toBe(groups.length);
      }
    });
  });
});
