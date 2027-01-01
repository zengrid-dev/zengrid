import type { GridPlugin, Zengrid } from '@zengrid/core';
import {
  buildPluginRefMap,
  installMissingPlugins,
  requiresPluginRemount,
  syncGridProps,
  type SyncedState,
} from './sync';

function makePlugin(name: string): GridPlugin {
  return { name, phase: 10, setup: () => undefined };
}

function makeMockGrid() {
  const installed = new Map<string, GridPlugin>();
  const calls: string[] = [];

  const grid = {
    getGridApi: () => ({ getMethod: () => undefined }),
    getPluginHost: () => ({
      has: (name: string) => installed.has(name),
    }),
    usePlugin: (plugin: GridPlugin) => {
      calls.push(`plugin:${plugin.name}`);
      installed.set(plugin.name, plugin);
    },
    setData: (data: unknown[][]) => {
      calls.push(`setData:${data.length}`);
    },
    updateOptions: (opts: Record<string, unknown>) => {
      calls.push(`updateOptions:${Object.keys(opts).sort().join(',')}`);
    },
    refresh: () => {
      calls.push('refresh');
    },
  } as unknown as Zengrid;

  return { grid, installed, calls };
}

describe('React plugin lifecycle and sync helpers', () => {
  it('requires remount on removal or replacement, not on addition or reorder', () => {
    const a = makePlugin('alpha');
    const b = makePlugin('beta');
    const aReplacement = makePlugin('alpha');
    const prev = buildPluginRefMap([a]);

    expect(requiresPluginRemount(prev, [a])).toBe(false);
    expect(requiresPluginRemount(prev, [a, b])).toBe(false);
    expect(requiresPluginRemount(prev, [b, a])).toBe(false);
    expect(requiresPluginRemount(prev, [])).toBe(true);
    expect(requiresPluginRemount(prev, [b])).toBe(true);
    expect(requiresPluginRemount(prev, [aReplacement])).toBe(true);
  });

  it('installs only missing plugins', () => {
    const { grid, calls } = makeMockGrid();
    const a = makePlugin('alpha');
    const b = makePlugin('beta');

    expect(installMissingPlugins(grid, [a])).toEqual(['alpha']);
    expect(installMissingPlugins(grid, [a, b])).toEqual(['beta']);
    expect(calls).toEqual(['plugin:alpha', 'plugin:beta']);
  });

  it('syncGridProps installs plugins before setData and skips setData in backend mode', () => {
    const { grid, calls } = makeMockGrid();
    const a = makePlugin('alpha');
    const synced: SyncedState = {
      data: undefined,
      columns: undefined,
      options: {},
      pluginRefs: new Map(),
    };

    syncGridProps(grid, synced, {
      plugins: [a],
      data: [['x']],
      dataMode: 'frontend',
    });

    expect(calls.indexOf('plugin:alpha')).toBeLessThan(calls.indexOf('setData:1'));

    calls.length = 0;
    syncGridProps(grid, synced, {
      plugins: [a],
      data: [['x'], ['y']],
      dataMode: 'backend',
    });
    expect(calls.some((c) => c.startsWith('setData:'))).toBe(false);
  });

  it('syncGridProps resets undefined data in frontend mode and forwards undefined option resets', () => {
    const { grid, calls } = makeMockGrid();
    const data = [['x']];
    const cols = [{ field: 'a', header: 'A' }];
    const synced: SyncedState = {
      data,
      columns: cols,
      options: { headerHeight: 40, rowCount: 1, colCount: 1, rowHeight: 30, colWidth: 100 },
      pluginRefs: new Map(),
    };

    const next = syncGridProps(grid, synced, {
      data: undefined,
      columns: undefined,
      headerHeight: undefined,
    });

    expect(calls).toContain('setData:0');
    expect(calls.some((c) => c.includes('columns') && c.includes('headerHeight'))).toBe(true);
    expect(next.data).toBeUndefined();
    expect(next.columns).toBeUndefined();
  });
});
