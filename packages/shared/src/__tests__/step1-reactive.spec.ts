import { ReactiveState } from '../reactive/reactive-state';
import { BatchProcessor } from '../reactive/batch-processor';
import { BatchQueue } from '../reactive/core/batch-queue';
import { BatchManager } from '../reactive/core/batch-manager';
import { SubscriptionManager } from '../reactive/core/subscription-manager';
import { ObjectPool } from '../patterns/object-pool';

describe('reactive & reactive/core coverage & contracts', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('ReactiveState, SubscriptionManager, BatchManager', () => {
    class Store extends ReactiveState<number, { key: string; val: number }> {
      set(key: string, val: number): void {
        this.setState(key, val, { key, val });
      }
      get(key: string): number | undefined {
        return this.getState(key);
      }
      all(): Map<string, number> {
        return this.getAllState();
      }
      has(key: string): boolean {
        return this.hasState(key);
      }
      del(key: string, notify = true): void {
        this.deleteState(key, notify ? { key, val: -1 } : undefined);
      }
      keys(): string[] {
        return this.getKeys();
      }
      runBatch(fn: () => void): void {
        this.batch(fn);
      }
    }

    it('delivers removals once with their containing batch and only for existing keys', () => {
      const store = new Store();
      store.set('a', 1);
      store.set('b', 2);
      const onChange = jest.fn();
      const onBatchChange = jest.fn();
      const targeted = jest.fn();
      store.subscribeGlobal({ onChange, onBatchChange });
      store.subscribeToKey('a', { onChange: targeted });
      store.runBatch(() => {
        store.runBatch(() => store.del('a'));
        store.del('a');
        store.set('b', 3);
        expect(store.has('a')).toBe(false);
        expect(targeted).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
      });
      expect(targeted).toHaveBeenCalledTimes(1);
      expect(targeted).toHaveBeenCalledWith({ key: 'a', val: -1 });
      expect(onBatchChange).toHaveBeenCalledTimes(1);
      expect(onBatchChange).toHaveBeenCalledWith([{ key: 'a', val: -1 }, { key: 'b', val: 3 }]);
      store.del('b');
      store.del('missing');
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith({ key: 'b', val: -1 });
    });

    it('handles targeted/global subs, batching, nested batch, history, errors, and destroy', () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const store = new Store(undefined, undefined, 2);
      const events: number[] = [];
      const batched: number[] = [];

      const unsubKey = store.subscribeToKey('a', {
        onChange: (e) => events.push(e.val),
        onBatchChange: (es) => batched.push(...es.map((x) => x.val)),
      });
      store.subscribeToKey('a', {
        onChange: () => {
          throw new Error('key-err');
        },
      });
      const unsubGlobal = store.subscribeGlobal({
        onChange: (e) => events.push(100 + e.val),
      });
      store.subscribeGlobal({
        onChange: () => {
          throw new Error('global-err');
        },
      });

      expect(store.getSubscriberCount('a')).toBe(2);
      expect(store.getGlobalSubscriberCount()).toBe(2);

      store.set('a', 1);
      expect(store.get('a')).toBe(1);
      expect(store.has('a')).toBe(true);
      expect(store.keys()).toEqual(['a']);
      expect(store.all().get('a')).toBe(1);
      expect(events).toEqual([1, 101]);

      // Empty batch no-op
      store.runBatch(() => {});

      // Nested batch merges into single flush
      store.runBatch(() => {
        store.set('a', 2);
        store.runBatch(() => {
          store.set('a', 3);
        });
      });
      expect(batched).toEqual([2, 3]);
      expect(store.getEventHistory().map((e) => e.val)).toEqual([2, 3]);
      expect(store.getLastEvents(1).map((e) => e.val)).toEqual([3]);

      store.del('a', true);
      expect(store.has('a')).toBe(false);
      store.del('a', false);
      store.clearEventHistory();
      expect(store.getEventHistory()).toEqual([]);

      unsubKey();
      unsubGlobal();
      expect(errSpy).toHaveBeenCalled();

      const sm = new SubscriptionManager<number>();
      expect(sm.hasKeySubscribers('x')).toBe(false);
      const off = sm.subscribeToKey('x', { onChange: () => {} });
      expect(sm.hasKeySubscribers('x')).toBe(true);
      off();
      expect(sm.hasKeySubscribers('x')).toBe(false);
      sm.subscribeToKey('x', {
        onChange: () => {},
        onBatchChange: () => {
          throw new Error('batch-err');
        },
      });
      sm.subscribeGlobal({
        onChange: () => {},
        onBatchChange: () => {
          throw new Error('gbatch-err');
        },
      });
      sm.notifyBatch(new Map([['x', [1]]]));
      sm.clear();

      const bm = new BatchManager<number>();
      bm.enterBatch();
      bm.addEvent('k', 1);
      bm.addEvent('k', 2);
      expect(bm.groupEventsByKey(bm.flushEvents()).get('k')).toEqual([1, 2]);
      bm.clear();
      store.destroy();
    });
  });

  describe('BatchProcessor & BatchQueue', () => {
    it('batches items, deduplicates, handles maxBatchSize, errors, clear, and destroy', () => {
      jest.useFakeTimers();
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const processed: number[][] = [];
      const bp = new BatchProcessor<number>({
        process: (items) => processed.push(items),
        delay: 20,
        maxBatchSize: 3,
        deduplicate: (items) => Array.from(new Set(items)),
      });

      expect(bp.isIdle()).toBe(true);
      bp.add(1);
      bp.add(1);
      expect(bp.size()).toBe(2);
      expect(bp.isIdle()).toBe(false);
      jest.advanceTimersByTime(20);
      expect(processed).toEqual([[1]]);

      bp.addMany([2, 3, 4]); // hits maxBatchSize -> immediate flush
      expect(processed).toEqual([[1], [2, 3, 4]]);

      bp.add(5);
      bp.clear();
      expect(bp.size()).toBe(0);
      jest.advanceTimersByTime(20);
      expect(processed).toEqual([[1], [2, 3, 4]]);

      bp.add(6);
      bp.destroy();
      expect(processed).toEqual([[1], [2, 3, 4], [6]]);

      const failing = new BatchProcessor<number>({
        process: () => {
          throw new Error('proc-fail');
        },
      });
      failing.add(1);
      failing.flush();
      failing.flush(); // empty no-op
      expect(errSpy).toHaveBeenCalled();

      const q = new BatchQueue<number>();
      q.add(1);
      q.clear();
      expect(q.isEmpty()).toBe(true);
    });
  });

  describe('ObjectPool (canonical)', () => {
    it('supports validate, reset error isolation, factory errors, maxSize, shrink, and destroy', () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      let id = 0;
      const pool = new ObjectPool(
        () => ({ id: ++id, ok: true }),
        (o) => {
          if (!o.ok) throw new Error('reset-fail');
          o.ok = true;
        },
        {
          validate: (o) => o.ok,
          initialSize: 1,
          maxSize: 2,
        }
      );

      const a = pool.acquire();
      expect(pool.size()).toBe(0);
      const b = pool.acquire(); // miss path
      a.ok = false;
      pool.release(a); // reset throws -> discarded
      expect(errSpy).toHaveBeenCalled();
      pool.release(b);
      const extra1 = pool.acquire();
      const extra2 = pool.acquire();
      const extra3 = pool.acquire();
      pool.releaseMany([extra1, extra2, extra3]); // hits maxSize
      expect(pool.size()).toBe(2);

      // Force invalid object on acquire path
      const invalid = { id: 9, ok: false };
      pool.shrink(1);
      expect(pool.size()).toBe(1);
      (pool as any).available.push(invalid);
      const replaced = pool.acquire();
      expect(replaced.ok).toBe(true);

      const batch = pool.acquireMany(2);
      expect(batch).toHaveLength(2);
      const stats = pool.getStats();
      expect(stats.created).toBeGreaterThan(0);
      pool.destroy();
      expect(pool.size()).toBe(0);
      expect(pool.getStats().hitRate).toBe(0);

      const badFactory = new ObjectPool(
        () => {
          throw new Error('boom');
        },
        () => {}
      );
      expect(() => badFactory.acquire()).toThrow('boom');
    });
  });
});
