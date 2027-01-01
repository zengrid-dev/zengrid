import {
  EventEmitter as SharedEventEmitter,
  ObjectPool as SharedObjectPool,
  createIndexMap as sharedCreateIndexMap,
  createIdentityIndexMap as sharedCreateIdentityIndexMap,
} from '@zengrid/shared';
import { EventEmitter as EventsEventEmitter } from '../events/event-emitter';
import { EventEmitter as UtilsEventEmitter } from '../utils/event-emitter';
import { DependencyGraph } from '../utils/dependency-graph';
import { createIndexMap, createIdentityIndexMap } from '../data/index-map';
import { MultiColumnSorter } from '../features/sorting/multi-column-sorter';

describe('Step 2 deduplication & layer boundary regressions', () => {
  it('re-exports the exact canonical IndexMap factories from @zengrid/shared', () => {
    expect(createIndexMap).toBe(sharedCreateIndexMap);
    expect(createIdentityIndexMap).toBe(sharedCreateIdentityIndexMap);

    const idMap = createIdentityIndexMap(100_000);
    expect(idMap.length).toBe(100_000);
    expect(idMap.toDataIndex(42)).toBe(42);
    expect(idMap.toVisualIndex(42)).toBe(42);
    expect(idMap.toDataIndex(-1)).toBe(-1);
    expect(idMap.toVisualIndex(100_000)).toBe(-1);
    expect(() => createIdentityIndexMap(-1)).toThrow(RangeError);
  });

  it('re-exports the exact canonical EventEmitter from @zengrid/shared and is once-reentrancy safe', () => {
    expect(EventsEventEmitter).toBe(SharedEventEmitter);
    expect(UtilsEventEmitter).toBe(SharedEventEmitter);

    const emitter = new UtilsEventEmitter();
    let count = 0;
    emitter.once('ping', () => {
      count++;
      if (count === 1) {
        emitter.emit('ping', null);
      }
    });
    emitter.emit('ping', null);
    expect(count).toBe(1);
  });

  it('keeps DependencyGraph facade collision-free between string and object nodes', () => {
    const graph = new DependencyGraph<string | { id: number }>();
    const obj = { id: 0 };
    graph.addDependency('__node_0', obj);
    expect(graph.size()).toBe(2);
    expect(graph.getDependencies('__node_0')).toEqual([obj]);
    expect(graph.getDependents(obj)).toEqual(['__node_0']);
    expect(graph.wouldCreateCycle(obj, '__node_0')).toBe(true);
    expect(graph.hasCycle()).toBe(false);
    expect(graph.topologicalSort()).toEqual([obj, '__node_0']);
  });

  it('sorts multi-column data stably with null handling via shared timsortIndices', () => {
    const sorter = new MultiColumnSorter();
    const data = [
      { id: 0, group: 'b', val: 2 },
      { id: 1, group: 'a', val: null },
      { id: 2, group: 'a', val: 1 },
      { id: 3, group: 'a', val: 1 },
      { id: 4, group: 'b', val: 1 },
    ];
    const indices = sorter.sort(data, {
      columns: [
        { field: 'group', direction: 'asc' },
        { field: 'val', direction: 'asc' },
      ],
    });
    // Stable within equal keys (2 before 3)
    expect(indices.indexOf(2)).toBeLessThan(indices.indexOf(3));
    expect(indices.slice(-2)).toEqual([4, 0]);
  });

  it('canonical ObjectPool preserves prewarm, reset, destroy, and accurate hitRate', () => {
    let created = 0;
    let resetCalls = 0;
    let destroyed = 0;
    const pool = new SharedObjectPool(
      () => ({ n: ++created }),
      (o) => {
        resetCalls++;
        o.n = 0;
      },
      { initialSize: 3, maxSize: 4 },
      () => {
        destroyed++;
      }
    );

    expect(pool.size()).toBe(3);
    const a = pool.acquire();
    expect(pool.getStats().hitRate).toBe(100);
    pool.release(a);
    expect(resetCalls).toBe(1);
    pool.destroy();
    expect(pool.size()).toBe(0);
    expect(destroyed).toBe(3);
    expect(pool.getStats().hitRate).toBe(0);
  });
});
