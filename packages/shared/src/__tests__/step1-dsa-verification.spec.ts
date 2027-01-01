import {
  DependencyGraph,
  IntervalTree,
  ColumnStore,
  SegmentTree,
  AggregationType,
  DisjointSet,
  BloomFilter,
  CommandStack,
  Trie,
  LRUCache,
  SuffixArray,
  RTree,
  detectSequence,
  autofill,
  VERSION,
} from '../index';
import { debounce, throttle, timeout } from '../utils/timing';
import { SubscriptionManager } from '../reactive/core/subscription-manager';
import { BatchQueue } from '../reactive/core/batch-queue';
import { ObjectPool } from '../patterns/object-pool';

/** Deterministic seeded PRNG (Mulberry32) for reproducible property testing. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Step 1 Failing-First Regression & Formal Property Verification (Part A)', () => {
  describe('VERSION & barrel exports', () => {
    it('matches package.json version 1.3.0', () => {
      expect(VERSION).toBe('1.3.0');
    });
  });

  describe('DependencyGraph invariants & property oracle', () => {
    it('allows valid diamond DAGs and rejects real cycles', () => {
      const g = new DependencyGraph();
      expect(g.addDependency('A2', 'A1')).toBe(true);
      expect(g.addDependency('A3', 'A1')).toBe(true);
      expect(g.addDependency('A4', 'A2')).toBe(true);
      expect(g.addDependency('A4', 'A3')).toBe(true);
      // Valid diamond edge: A4 depends on A1
      expect(g.wouldCreateCycle('A4', 'A1')).toBe(false);
      expect(g.addDependency('A4', 'A1')).toBe(true);
      // Real cycle: A1 depends on A4
      expect(g.wouldCreateCycle('A1', 'A4')).toBe(true);
      expect(g.addDependency('A1', 'A4')).toBe(false);
    });

    it('honors allowSelfLoops: true', () => {
      const g = new DependencyGraph({ allowSelfLoops: true });
      expect(g.wouldCreateCycle('A', 'A')).toBe(false);
      expect(g.addDependency('A', 'A')).toBe(true);
      expect(g.hasDependency('A', 'A')).toBe(true);
    });

    it('deduplicates transitive deps/dependents on diamond DAGs', () => {
      const g = new DependencyGraph();
      g.addDependency('B', 'A');
      g.addDependency('C', 'A');
      g.addDependency('D', 'B');
      g.addDependency('D', 'C');
      expect(g.getTransitiveDependencies('D').sort()).toEqual(['A', 'B', 'C']);
      expect(g.getTransitiveDependents('A').sort()).toEqual(['B', 'C', 'D']);
    });

    it('computes exact longest-path maxDepth on diamond DAGs even when short path visited first', () => {
      const g = new DependencyGraph();
      g.addDependency('D', 'A'); // short path registered first
      g.addDependency('B', 'A');
      g.addDependency('C', 'B');
      g.addDependency('D', 'C'); // longest path D->C->B->A has depth 3
      expect(g.getStats().maxDepth).toBe(3);
    });

    it('passes 200 random DAG property checks against brute-force reachability oracle', () => {
      const rng = makeRng(0xdecafbad);
      for (let trial = 0; trial < 200; trial++) {
        const n = 5 + Math.floor(rng() * 20);
        const g = new DependencyGraph();
        const deps = Array.from({ length: n }, () => new Set<number>());

        const canReach = (start: number, target: number): boolean => {
          const seen = new Set<number>([start]);
          const stack = [start];
          while (stack.length > 0) {
            const cur = stack.pop()!;
            if (cur === target) return true;
            for (const nxt of deps[cur]) {
              if (!seen.has(nxt)) {
                seen.add(nxt);
                stack.push(nxt);
              }
            }
          }
          return false;
        };

        for (let step = 0; step < n * 3; step++) {
          const from = Math.floor(rng() * n);
          const to = Math.floor(rng() * n);
          const expectedCycle = from === to || canReach(to, from);
          expect(g.wouldCreateCycle(from, to)).toBe(expectedCycle);
          const added = g.addDependency(from, to);
          expect(added).toBe(!expectedCycle);
          if (added) deps[from].add(to);
        }

        const topo = g.topologicalSort();
        expect(topo.hasCycle).toBe(false);
        const pos = new Map<number, number>();
        topo.order.forEach((node, idx) => pos.set(node as number, idx));
        for (let u = 0; u < n; u++) {
          for (const v of deps[u]) {
            expect(pos.get(v)!).toBeLessThan(pos.get(u)!);
          }
        }
      }
    });

    it('handles 20,000-node deep chains without stack overflow', () => {
      const g = new DependencyGraph();
      for (let i = 1; i < 20000; i++) {
        g.addNode(i);
      }
      for (let i = 1; i < 20000; i++) {
        // Direct add via edge list to test traversal depth safety
        g.addDependency(i, i - 1);
      }
      expect(g.getTransitiveDependents(0).length).toBe(19999);
      expect(g.topologicalSort().order.length).toBe(20000);
      expect(g.getStats().maxDepth).toBe(19999);
    });
  });

  describe('IntervalTree delete size, duplicate AVL rotations & oracle', () => {
    it('decrements size by exactly 1 on two-child delete', () => {
      const tree = new IntervalTree<string>({ balanced: false });
      const root = tree.insert({ start: 50, end: 60 }, 'root');
      tree.insert({ start: 20, end: 30 }, 'left');
      tree.insert({ start: 80, end: 90 }, 'right');
      tree.insert({ start: 70, end: 75 }, 'rl');
      tree.insert({ start: 90, end: 95 }, 'rr');
      expect(tree.size).toBe(5);
      expect(tree.delete(root)).toBe(true);
      expect(tree.size).toBe(4);
      expect(tree.inorder().length).toBe(4);
      expect(tree.validate()).toBe(true);
    });

    it('passes 1,500 random duplicate-heavy AVL operations vs naive array oracle', () => {
      const rng = makeRng(0x12345678);
      for (const balanced of [true, false]) {
        const tree = new IntervalTree<number>({ balanced, allowDuplicates: true });
        const oracle: Array<{ id: number | string; start: number; end: number; data: number }> = [];

        for (let step = 0; step < 750; step++) {
          const op = rng();
          if (op < 0.6 || oracle.length === 0) {
            const start = Math.floor(rng() * 10); // heavy duplicates
            const end = start + Math.floor(rng() * 12);
            const item = tree.insert({ start, end }, step);
            oracle.push({ id: item.id!, start, end, data: step });
          } else {
            const idx = Math.floor(rng() * oracle.length);
            const target = oracle.splice(idx, 1)[0];
            expect(tree.delete({ start: target.start, end: target.end, data: target.data, id: target.id })).toBe(true);
          }

          expect(tree.size).toBe(oracle.length);
          expect(tree.validate()).toBe(true);

          if (step % 25 === 0) {
            const qs = Math.floor(rng() * 12);
            const qe = qs + Math.floor(rng() * 10);
            const got = tree.search({ start: qs, end: qe }).map((x) => x.id).sort();
            const exp = oracle
              .filter((x) => x.start <= qe && x.end >= qs)
              .map((x) => x.id)
              .sort();
            expect(got).toEqual(exp);
          }
        }
      }
    });
  });

  describe('ColumnStore NullBitmap & Neumaier summation', () => {
    it('preserves null/undefined/NaN/non-numeric as null in int32 columns', () => {
      const store = new ColumnStore({
        rowCount: 6,
        columns: [{ name: 'ints', type: 'int32' }],
      });
      store.setColumn('ints', [100, null, 0, undefined, NaN, 'abc']);
      expect(store.getValue(0, 'ints')).toBe(100);
      expect(store.getValue(1, 'ints')).toBeNull();
      expect(store.getValue(2, 'ints')).toBe(0);
      expect(store.getValue(3, 'ints')).toBeNull();
      expect(store.getValue(4, 'ints')).toBeNull();
      expect(store.getValue(5, 'ints')).toBeNull();
      expect(store.aggregate('ints', 'sum')).toEqual({ operation: 'sum', column: 'ints', value: 100, count: 2 });
      expect(store.aggregate('ints', 'avg')).toEqual({ operation: 'avg', column: 'ints', value: 50, count: 2 });
      expect(store.aggregate('ints', 'min')).toEqual({ operation: 'min', column: 'ints', value: 0, count: 2 });
      expect(store.aggregate('ints', 'max')).toEqual({ operation: 'max', column: 'ints', value: 100, count: 2 });
      expect(store.aggregate('ints', 'count')).toEqual({ operation: 'count', column: 'ints', value: 2, count: 2 });
    });

    it('preserves null bitmap across addRows and resets on clear', () => {
      const store = new ColumnStore({
        rowCount: 2,
        columns: [{ name: 'n', type: 'int32' }],
      });
      store.setValue(0, 'n', null);
      store.setValue(1, 'n', 5);
      store.addRows(2);
      expect(store.getValue(0, 'n')).toBeNull();
      expect(store.getValue(1, 'n')).toBe(5);
      expect(store.getValue(2, 'n')).toBe(0);
      store.clear();
      expect(store.getValue(0, 'n')).toBe(0);
    });

    it('avoids catastrophic cancellation in float64 sum via Neumaier summation', () => {
      const store = new ColumnStore({
        rowCount: 3,
        columns: [{ name: 'f', type: 'float64' }],
      });
      store.setColumn('f', [1e16, 1, -1e16]);
      expect(store.aggregate('f', 'sum').value).toBe(1);
    });
  });

  describe('SegmentTree lazy sync, PRODUCT & CUSTOM rangeUpdate', () => {
    it('keeps validate() true after lazy SUM rangeUpdate', () => {
      const tree = new SegmentTree({ values: [1, 2, 3, 4, 5], type: AggregationType.SUM, lazy: true });
      tree.rangeUpdate(1, 3, 10);
      expect(tree.validate()).toBe(true);
      expect(tree.toArray()).toEqual([1, 12, 13, 14, 5]);
    });

    it('applies PRODUCT rangeUpdate multiplicatively to every element in range', () => {
      const tree = new SegmentTree({ values: [1, 2, 3, 4, 5], type: AggregationType.PRODUCT, lazy: true });
      tree.rangeUpdate(1, 3, 2); // [1, 4, 6, 8, 5]
      expect(tree.query(1, 3)).toBe(192);
      expect(tree.query(0, 4)).toBe(960);
      expect(tree.toArray()).toEqual([1, 4, 6, 8, 5]);
      expect(tree.validate()).toBe(true);
    });

    it('handles non-idempotent CUSTOM rangeUpdate accurately including full range', () => {
      const tree = new SegmentTree({
        values: ['a', 'b', 'c', 'd'],
        type: AggregationType.CUSTOM,
        customAggregate: (x, y) => x + y,
        identity: '',
        lazy: true,
      });
      tree.rangeUpdate(0, 3, '!');
      expect(tree.toArray()).toEqual(['a!', 'b!', 'c!', 'd!']);
      expect(tree.query(0, 3)).toBe('a!b!c!d!');
    });

    it('passes differential oracle across SUM/PRODUCT/MIN/MAX', () => {
      const rng = makeRng(0xabcdef01);
      for (const type of [AggregationType.SUM, AggregationType.PRODUCT, AggregationType.MIN, AggregationType.MAX]) {
        const ref = [2, 3, 1, 4, 2, 5, 1, 3, 2, 4, 1, 2];
        const tree = new SegmentTree({ values: ref, type, lazy: true });
        for (let step = 0; step < 300; step++) {
          const l = Math.floor(rng() * ref.length);
          const r = l + Math.floor(rng() * (ref.length - l));
          const op = rng();
          if (op < 0.35) {
            const v = type === AggregationType.PRODUCT ? 1 + Math.floor(rng() * 2) : Math.floor(rng() * 10);
            tree.rangeUpdate(l, r, v);
            for (let i = l; i <= r; i++) {
              ref[i] =
                type === AggregationType.SUM ? ref[i] + v
                : type === AggregationType.PRODUCT ? ref[i] * v
                : type === AggregationType.MIN ? Math.min(ref[i], v)
                : Math.max(ref[i], v);
            }
          } else if (op < 0.55) {
            const v = 1 + Math.floor(rng() * 5);
            tree.update(l, v);
            ref[l] = v;
          } else {
            let expected =
              type === AggregationType.SUM ? 0
              : type === AggregationType.PRODUCT ? 1
              : type === AggregationType.MIN ? Infinity
              : -Infinity;
            for (let i = l; i <= r; i++) {
              expected =
                type === AggregationType.SUM ? expected + ref[i]
                : type === AggregationType.PRODUCT ? expected * ref[i]
                : type === AggregationType.MIN ? Math.min(expected, ref[i])
                : Math.max(expected, ref[i]);
            }
            expect(tree.query(l, r)).toBe(expected);
          }
          expect(tree.validate()).toBe(true);
        }
      }
    });
  });

  describe('timing.ts zero timer leaks', () => {
    it('does not leak timers on throttle() maxWait loop or flush() or aborted timeout()', async () => {
      jest.useFakeTimers();
      let nextId = 1;
      const active = new Set<number>();
      const origSet = globalThis.setTimeout;
      const origClear = globalThis.clearTimeout;
      const setSpy = jest.spyOn(globalThis, 'setTimeout').mockImplementation(((cb: any, ms?: number, ...args: any[]) => {
        const id = nextId++;
        active.add(id);
        const real = origSet(() => {
          active.delete(id);
          cb(...args);
        }, ms);
        (real as any).__trackId = id;
        (active as any)[id] = real;
        return real;
      }) as any);
      const clearSpy = jest.spyOn(globalThis, 'clearTimeout').mockImplementation(((handle: any) => {
        if (handle && (handle as any).__trackId) active.delete((handle as any).__trackId);
        return origClear(handle);
      }) as any);

      try {
        const fn = jest.fn();
        const throttled = throttle(fn, 100);
        for (let i = 0; i < 10; i++) {
          throttled(i);
          jest.advanceTimersByTime(100);
          throttled(i + 100);
        }
        expect(active.size).toBeLessThanOrEqual(1);
        throttled.cancel();
        expect(active.size).toBe(0);

        const debounced = debounce(fn, 100);
        debounced('x');
        debounced.flush();
        expect(active.size).toBe(0);

        const ac = new AbortController();
        const p = timeout(5000, 'late', ac.signal);
        expect(active.size).toBe(1);
        ac.abort();
        await expect(p).rejects.toThrow();
        expect(active.size).toBe(0);
      } finally {
        setSpy.mockRestore();
        clearSpy.mockRestore();
        jest.useRealTimers();
      }
    });
  });

  describe('DisjointSet non-root remove & oracle', () => {
    it('does not orphan descendants when removing an interior non-root node', () => {
      const ds = new DisjointSet<number>();
      for (let i = 1; i <= 8; i++) ds.makeSet(i);
      // Force nested rank trees so some nodes have children
      ds.union(1, 2);
      ds.union(3, 4);
      ds.union(1, 3); // 1 is root, 3 is interior child with child 4
      ds.union(5, 6);
      ds.union(7, 8);
      ds.union(5, 7);
      ds.union(1, 5);
      // Remove interior node 3 (before calling find(4) so 4 still points to 3)
      expect(ds.remove(3)).toBe(true);
      expect(ds.has(3)).toBe(false);
      expect(ds.connected(1, 4)).toBe(true);
      expect(ds.getSetSize(1)).toBe(7);
      expect(() => ds.getSets()).not.toThrow();
    });

    it('passes 1,000 random makeSet/union/connected/remove ops vs naive partition oracle', () => {
      const rng = makeRng(0x31415926);
      const ds = new DisjointSet<number>();
      const groups: Set<number>[] = [];
      const findGroup = (x: number) => groups.findIndex((s) => s.has(x));

      for (let step = 0; step < 1000; step++) {
        const x = Math.floor(rng() * 30);
        const y = Math.floor(rng() * 30);
        const op = rng();

        if (op < 0.35) {
          ds.makeSet(x);
          if (findGroup(x) === -1) groups.push(new Set([x]));
        } else if (op < 0.7) {
          const ok = ds.union(x, y);
          const gx = findGroup(x);
          const gy = findGroup(y);
          const exp = gx !== -1 && gy !== -1 && gx !== gy;
          expect(ok).toBe(exp);
          if (exp) {
            for (const v of groups[gy]) groups[gx].add(v);
            groups.splice(gy, 1);
          }
        } else if (op < 0.85) {
          const ok = ds.remove(x);
          const gx = findGroup(x);
          expect(ok).toBe(gx !== -1);
          if (gx !== -1) {
            groups[gx].delete(x);
            if (groups[gx].size === 0) groups.splice(gx, 1);
          }
        } else {
          const gx = findGroup(x);
          const gy = findGroup(y);
          expect(ds.connected(x, y)).toBe(gx !== -1 && gx === gy);
          expect(ds.getSetSize(x)).toBe(gx === -1 ? 0 : groups[gx].size);
        }
        expect(ds.numSets).toBe(groups.length);
      }
    });
  });

  describe('BloomFilter accuracy & safe bounds', () => {
    it('handles zero itemCount safely and keeps FP rate near theoretical optimum', () => {
      expect(BloomFilter.optimalSize(0, 0.01)).toBeGreaterThanOrEqual(1);
      expect(BloomFilter.optimalHashCount(100, 0)).toBeGreaterThanOrEqual(1);

      const bf = new BloomFilter(500000, 7);
      for (let i = 0; i < 50000; i++) bf.add(`item_${i}`);
      for (let i = 0; i < 50000; i++) expect(bf.contains(`item_${i}`)).toBe(true);
      let fp = 0;
      for (let i = 50000; i < 100000; i++) if (bf.contains(`item_${i}`)) fp++;
      // Theoretical optimal FP rate at m=500k, n=50k, k=7 is ~0.82% (buggy code was 2.41%)
      expect(fp / 50000).toBeLessThan(0.013);
    });
  });

  describe('CommandStack, Trie, LRUCache, Reactive & SequenceDetector', () => {
    it('Trie does not drift wordCount on duplicate inserts and deletes emoji accurately', () => {
      const trie = new Trie();
      trie.insert('app');
      trie.insert('app');
      trie.insert('apple');
      expect(trie.find('app').count).toBe(2);
      trie.insert('😀');
      trie.insert('🚀go');
      expect(trie.search('😀')).toBe(true);
      expect(trie.delete('😀')).toBe(true);
      expect(trie.search('😀')).toBe(false);
      expect(trie.delete('🚀go')).toBe(true);
      expect(trie.search('🚀go')).toBe(false);
    });

    it('LRUCache resets TTL on overwrite and removes before onEvict', () => {
      jest.useFakeTimers();
      try {
        let evictedStillPresent = true;
        let sizeInsideEvict = -1;
        const cache = new LRUCache<string, number>({
          capacity: 1,
          ttl: 1000,
          onEvict: (key) => {
            evictedStillPresent = cache.has(key);
            sizeInsideEvict = cache.size();
          },
        });
        cache.set('a', 1);
        jest.advanceTimersByTime(800);
        cache.set('a', 2);
        jest.advanceTimersByTime(500);
        expect(cache.get('a')).toBe(2);
        cache.set('b', 3);
        expect(evictedStillPresent).toBe(false);
        expect(sizeInsideEvict).toBe(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('SubscriptionManager & BatchQueue handle 150,000 events without stack overflow', () => {
      const big = Array.from({ length: 150000 }, (_, i) => i);
      const q = new BatchQueue<number>();
      expect(() => q.addMany(big)).not.toThrow();
      expect(q.size()).toBe(150000);

      const sm = new SubscriptionManager<number>();
      let received = 0;
      sm.subscribeGlobal({ onChange: () => {}, onBatchChange: (evts) => (received = evts.length) });
      const map = new Map<string, number[]>([['k', big]]);
      expect(() => sm.notifyBatch(map)).not.toThrow();
      expect(received).toBe(150000);
    });

    it('ObjectPool reports hitRate in [0, 100] after prewarm()', () => {
      const pool = new ObjectPool(() => ({}), () => {}, { initialSize: 50, maxSize: 100 });
      pool.acquire();
      expect(pool.getStats().hitRate).toBe(100);
    });

    it('sequence-detector supports days, months, DST-safe ISO dates, zero-padded text, and rejects blanks', () => {
      expect(detectSequence(['', '']).type).not.toBe('arithmetic');
      expect(autofill(['Mon', 'Tue'], 5)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
      expect(autofill(['Sat', 'Sun'], 4)).toEqual(['Sat', 'Sun', 'Mon', 'Tue']);
      expect(autofill(['Jan', 'Feb'], 4)).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
      expect(autofill(['Nov', 'Dec'], 4)).toEqual(['Nov', 'Dec', 'Jan', 'Feb']);
      expect(autofill(['2026-03-07', '2026-03-08'], 4)).toEqual([
        '2026-03-07',
        '2026-03-08',
        '2026-03-09',
        '2026-03-10',
      ]);
      expect(autofill(['Item 01', 'Item 02'], 4)).toEqual(['Item 01', 'Item 02', 'Item 03', 'Item 04']);
    });

    it('CommandStack evicts oldest in O(1) ring order at maxSize=1000', () => {
      const stack = new CommandStack({ maxSize: 1000 });
      for (let i = 0; i < 2000; i++) {
        stack.execute({ description: `C${i}`, execute() {}, undo() {} });
      }
      expect(stack.getUndoCount()).toBe(1000);
      expect(stack.getUndoHistory()[0]).toBe('C1000');
      expect(stack.getUndoHistory()[999]).toBe('C1999');
    });
  });

  describe('SuffixArray & RTree differential oracles', () => {
    it('SuffixArray matches brute-force substring positions across repeated & random strings', () => {
      const rng = makeRng(0x55aa55aa);
      const texts = ['banana', 'ababa'.repeat(200), 'a'.repeat(500), 'foo\0bar\0foobar'];
      const alpha = 'abc';
      for (let t = 0; t < 20; t++) {
        texts.push(Array.from({ length: 120 }, () => alpha[Math.floor(rng() * alpha.length)]).join(''));
      }
      for (const text of texts) {
        const sa = new SuffixArray(text, { caseSensitive: true });
        for (let q = 0; q < 15; q++) {
          const start = Math.floor(rng() * text.length);
          const len = 1 + Math.floor(rng() * 5);
          const pat = text.slice(start, start + len);
          const expected: number[] = [];
          let pos = text.indexOf(pat);
          while (pos !== -1) {
            expected.push(pos);
            pos = text.indexOf(pat, pos + 1);
          }
          expect(sa.search(pat)).toEqual(expected);
          expect(sa.count(pat)).toBe(expected.length);
        }
      }
    });

    it('RTree nearest() and search() match brute-force Euclidean & AABB oracle', () => {
      const rng = makeRng(0x778899aa);
      const rt = new RTree<number>();
      const items: Array<{ rect: { minX: number; minY: number; maxX: number; maxY: number }; data: number }> = [];
      for (let i = 0; i < 400; i++) {
        const x = rng() * 1000;
        const y = rng() * 1000;
        const rect = { minX: x, minY: y, maxX: x + rng() * 20, maxY: y + rng() * 20 };
        rt.insert(rect, i);
        items.push({ rect, data: i });
      }
      const dist = (r: { minX: number; minY: number; maxX: number; maxY: number }, x: number, y: number) => {
        const dx = Math.max(r.minX - x, 0, x - r.maxX);
        const dy = Math.max(r.minY - y, 0, y - r.maxY);
        return Math.sqrt(dx * dx + dy * dy);
      };
      for (let q = 0; q < 50; q++) {
        const px = rng() * 1000;
        const py = rng() * 1000;
        const got = rt.nearest(px, py, 10);
        const expDists = items.map((it) => dist(it.rect, px, py)).sort((a, b) => a - b).slice(0, 10);
        expect(got.length).toBe(10);
        got.forEach((r, idx) => expect(r.distance!).toBeCloseTo(expDists[idx], 8));
      }
      rt.rebuild();
      for (let q = 0; q < 50; q++) {
        const x = rng() * 900;
        const y = rng() * 900;
        const box = { minX: x, minY: y, maxX: x + 80, maxY: y + 80 };
        const got = rt.search(box).map((r) => r.data).sort((a, b) => a - b);
        const exp = items
          .filter((it) => it.rect.minX <= box.maxX && it.rect.maxX >= box.minX && it.rect.minY <= box.maxY && it.rect.maxY >= box.minY)
          .map((it) => it.data)
          .sort((a, b) => a - b);
        expect(got).toEqual(exp);
      }
    });
  });
});
