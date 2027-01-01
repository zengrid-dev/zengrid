import {
  BitSet,
  SparseBitSet,
  canonicalKey,
  encodeCompositeKey,
  compareSemantic,
  semanticEquals,
  PagedChunkStore,
  bfs,
  bfsShortestPath,
  nodesAtDistance,
  stronglyConnectedComponents,
  RingBuffer,
} from '../index';

describe('Step 1 New Layer-0 Primitives & Graph Exports (Part B)', () => {
  describe('BitSet & SparseBitSet', () => {
    it('supports bit ops, popCount, resize, and clz32 iteration including bit 31', () => {
      const a = new BitSet(100);
      a.set(0);
      a.set(31);
      a.set(32);
      a.set(99);
      expect(a.popCount()).toBe(4);
      expect(a.toArray()).toEqual([0, 31, 32, 99]);
      expect(a.byteLength).toBe(16);

      const b = new BitSet(100);
      b.set(31);
      b.set(50);
      expect(a.and(b).toArray()).toEqual([31]);
      expect(a.or(b).toArray()).toEqual([0, 31, 32, 50, 99]);
      expect(a.xor(b).toArray()).toEqual([0, 32, 50, 99]);
      expect(a.andNot(b).toArray()).toEqual([0, 32, 99]);

      a.resize(32);
      expect(a.toArray()).toEqual([0, 31]);
      expect(a.popCount()).toBe(2);
    });

    it('SparseBitSet frees empty pages across huge row indices', () => {
      const s = new SparseBitSet();
      s.set(0);
      s.set(9_999_999);
      expect(s.pageCount).toBe(2);
      expect(s.popCount()).toBe(2);
      expect(s.toArray()).toEqual([0, 9_999_999]);
      s.clear(9_999_999);
      expect(s.pageCount).toBe(1);
      s.clear(0);
      expect(s.pageCount).toBe(0);
      expect(s.hasAny()).toBe(false);
    });
  });

  describe('CanonicalKeyEncoder', () => {
    it('prevents collisions across types, delimiters, key order, and special numbers', () => {
      const distinct = [
        undefined,
        null,
        false,
        true,
        0,
        1,
        '1',
        'null',
        'undefined',
        NaN,
        Infinity,
        -Infinity,
        1n,
        new Date(1),
        new Date(NaN),
        ['a;b', 'c'],
        ['a', 'b;c'],
        { a: 1, b: 2 },
        { a: '1', b: 2 },
        new Uint8Array([1, 2]),
      ];
      const keys = distinct.map((v) => canonicalKey(v));
      expect(new Set(keys).size).toBe(distinct.length);

      expect(canonicalKey(-0)).toBe(canonicalKey(0));
      expect(canonicalKey({ b: 2, a: 1 })).toBe(canonicalKey({ a: 1, b: 2 }));
      expect(encodeCompositeKey(['x|y', 'z'])).not.toBe(encodeCompositeKey(['x', 'y|z']));

      const cyclic: Record<string, unknown> = {};
      cyclic.self = cyclic;
      expect(() => canonicalKey(cyclic)).toThrow(TypeError);
      expect(() => canonicalKey(Symbol('x'))).toThrow(TypeError);
    });
  });

  describe('SemanticComparators', () => {
    it('handles epsilon, UTC calendar dates, Unicode NFC, null policies, and cross-type separation', () => {
      expect(semanticEquals(0.1 + 0.2, 0.3, { epsilon: 1e-12 })).toBe(true);
      expect(semanticEquals(1000, 1000.0005, { relativeEpsilon: 1e-6 })).toBe(true);
      expect(semanticEquals('caf\u00e9', 'cafe\u0301', { nfcNormalize: true })).toBe(true);
      expect(
        semanticEquals(new Date('2026-03-08T23:59:59Z'), '2026-03-08', { dateMode: 'calendar-day' })
      ).toBe(true);
      expect(compareSemantic(true, 'false')).not.toBe(0);
      expect(compareSemantic(null, 1, { nullPolicy: 'nulls-first' })).toBe(-1);
      expect(compareSemantic(null, 1, { nullPolicy: 'nulls-last' })).toBe(1);
      expect(semanticEquals('', null, { treatEmptyStringAsNull: true })).toBe(true);
      expect(semanticEquals('', null, { treatEmptyStringAsNull: false })).toBe(false);
    });
  });

  describe('PagedChunkStore', () => {
    it('stores sparse million-row indices without dense allocation and respects pinned pages', () => {
      const evicted: number[] = [];
      const store = new PagedChunkStore<string>({
        pageSize: 4,
        maxPages: 2,
        onEvictPage: (pageIdx) => evicted.push(pageIdx),
      });
      store.set(1, 'dirty');
      store.pinPage(0); // protect page 0
      store.set(1_000_000, 'far');
      store.set(2_000_000, 'further');
      store.set(3_000_000, 'evicts-1m');
      expect(store.get(1)).toBe('dirty'); // pinned survives!
      expect(store.isPinned(0)).toBe(true);
      expect(evicted).toEqual([250_000]);
      expect(store.get(1_000_000)).toBeUndefined();
      expect(store.getRange(0, 4)).toEqual([undefined, 'dirty', undefined, undefined]);
      expect(store.getStats().pinnedPages).toBe(1);
      expect(store.getStats().cachedPages).toBe(2);
    });
  });

  describe('Graph exports & RingBuffer pop', () => {
    it('exports BFS and iterative Tarjan SCC handling 20,000-node chains', () => {
      const g = new Map<number, Set<number>>();
      for (let i = 0; i < 20000; i++) {
        g.set(i, i + 1 < 20000 ? new Set([i + 1]) : new Set());
      }
      expect(bfs(g, 0).length).toBe(20000);
      expect(bfsShortestPath(g, 0, 50).cost).toBe(50);
      expect(nodesAtDistance(g, 0, 100)).toEqual([100]);
      expect(stronglyConnectedComponents(g).length).toBe(20000);
    });

    it('supports RingBuffer.pop() cleanly for CommandStack backing', () => {
      const rb = new RingBuffer<string>(3);
      rb.push('a');
      rb.push('b');
      rb.push('c');
      rb.push('d'); // evicts 'a'
      expect(rb.toArray()).toEqual(['b', 'c', 'd']);
      expect(rb.pop()).toBe('d');
      expect(rb.pop()).toBe('c');
      expect(rb.toArray()).toEqual(['b']);
    });
  });
});
