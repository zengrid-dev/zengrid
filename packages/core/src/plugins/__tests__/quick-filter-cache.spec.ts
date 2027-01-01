import { GridApiImpl } from '../../grid/grid-api';
import { PluginHost } from '../../grid/plugin-host';
import { GridStoreImpl } from '../../reactive/store';
import { EventEmitter } from '../../utils';
import { createCorePlugin } from '../core-plugin';
import { createFilterPlugin } from '../filter-plugin';

function setup(usePipeline = true) {
  const store = new GridStoreImpl();
  const host = new PluginHost(store, new GridApiImpl(store, new EventEmitter()));
  host.use(
    createCorePlugin({
      initialData: [
        ['a', 0],
        ['b', 0],
        ['c', 0],
      ],
    })
  );
  host.use(createFilterPlugin({ colCount: 2, usePipeline }));
  return { store, host };
}

it('reads indexed source values once across searches and only rereads dirty rows', () => {
  const { store, host } = setup();
  const values = ['X', 'XY', 'Z'];
  const getValue = jest.fn((row: number, col: number) => (col === 1 ? values[row] : null));
  try {
    store.exec('filter:init', 2, { getValue });
    store.exec('filter:setQuickFilter', 'x', [1]);
    expect(store.get('pipeline.filter')).toEqual([0, 1]);
    expect(getValue).toHaveBeenCalledTimes(3);
    store.exec('filter:setQuickFilter', 'xy', [1]);
    expect(store.get('pipeline.filter')).toEqual([1]);
    expect(getValue).toHaveBeenCalledTimes(3);
    values[0] = 'xy';
    store.exec('filter:invalidateRows', [0]);
    expect(store.get('pipeline.filter')).toEqual([0, 1]);
    expect(getValue).toHaveBeenCalledTimes(4);
    store.exec('filter:setQuickFilter', 'x', [0]);
    expect(store.get('pipeline.filter')).toEqual([]);
    expect(getValue).toHaveBeenCalledTimes(7);
    store.exec('filter:init', 2);
    store.exec('filter:setQuickFilter', 'b', [0]);
    expect(store.get('pipeline.filter')).toEqual([1]);
  } finally {
    host.destroy();
  }
});

it('indexes only the loaded sparse source indices, preserving their order', () => {
  const { store, host } = setup();
  const getValue = jest.fn((row: number) => (row === 900_000 ? 'yes' : 'no'));
  try {
    store.set('rows.count', 1000000);
    store.set('rows.raw', []);
    store.set('rows.indices', [900_000, 900_001]);
    store.exec('filter:init', 2, { getValue });
    store.exec('filter:setQuickFilter', 'yes', [1]);
    expect(store.get('pipeline.filter')).toEqual([900_000]);
    expect(getValue).toHaveBeenCalledTimes(2);
  } finally {
    host.destroy();
  }
});

it('keeps the standalone raw fallback and supports later replacement', () => {
  const { store, host } = setup();
  try {
    store.exec('filter:setQuickFilter', 'B');
    expect(store.get('pipeline.filter')).toEqual([1]);
    store.exec('core:setData', [
      ['b', 0],
      ['a', 1],
    ]);
    store.exec('filter:reapply');
    expect(store.get('pipeline.filter')).toEqual([0]);
  } finally {
    host.destroy();
  }
});

it('exports the same backend query without reading local values or changing view order', () => {
  const { store, host } = setup(false);
  const getValue = jest.fn();
  try {
    store.exec('filter:init', 2, { getValue });
    store.exec('filter:setQuickFilter', 'xy', [1]);
    expect(store.get('pipeline.filter')).toBeUndefined();
    expect(store.get('filter.quickFilter')).toEqual({ query: 'xy', columns: [1] });
    expect(getValue).not.toHaveBeenCalled();
  } finally {
    host.destroy();
  }
});
