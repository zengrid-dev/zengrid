import type { GridPlugin } from '../reactive/types';
import type { Zengrid } from './grid-core';

const aliases = new WeakMap<Zengrid, WeakMap<GridPlugin, GridPlugin>>();
function registrations(grid: Zengrid) {
  let map = aliases.get(grid);
  if (!map) {
    map = new WeakMap();
    aliases.set(grid, map);
  }
  return map;
}

/** Builds a name -> plugin reference map for addition/removal/replacement checks. */
export function buildPluginRefMap(plugins: readonly GridPlugin[]): Map<string, GridPlugin> {
  const map = new Map<string, GridPlugin>();
  for (const plugin of plugins) {
    if (map.has(plugin.name)) throw new Error('Duplicate grid plugin: ' + plugin.name);
    map.set(plugin.name, plugin);
  }
  return map;
}

/** Does the plugin chain need to be reinstalled? */
export function requiresPluginRemount(
  prevRefs: ReadonlyMap<string, GridPlugin>,
  nextPlugins: readonly GridPlugin[]
): boolean {
  const nextRefs = buildPluginRefMap(nextPlugins);
  for (const [name, prevPlugin] of prevRefs) {
    const nextPlugin = nextRefs.get(name);
    if (!nextPlugin || nextPlugin !== prevPlugin) {
      return true;
    }
  }
  return false;
}

/** Installs any plugins not yet registered on the grid's `PluginHost`. */
export function installMissingPlugins(
  instance: Zengrid,
  plugins: readonly GridPlugin[],
  previous?: ReadonlyMap<string, GridPlugin>
): string[] {
  const host = instance.getPluginHost();
  const installed: string[] = [];
  for (const plugin of plugins) {
    if (previous?.has(plugin.name)) continue;
    if (host.has(plugin.name) && previous) {
      // Preserve built-in dependencies and run user setup in its own namespace.
      const wrapper: GridPlugin = {
        name: 'adapter:' + plugin.name,
        phase: plugin.phase,
        dependencies: plugin.dependencies,
        setup: plugin.setup.bind(plugin),
        dispose: plugin.dispose?.bind(plugin),
      };
      instance.usePlugin(wrapper);
      registrations(instance).set(plugin, wrapper);
      installed.push(plugin.name);
    } else if (!host.has(plugin.name)) {
      instance.usePlugin(plugin);
      installed.push(plugin.name);
    }
  }
  return installed;
}

export function syncPlugins(
  instance: Zengrid,
  previous: ReadonlyMap<string, GridPlugin>,
  next: readonly GridPlugin[]
) {
  if (!requiresPluginRemount(previous, next)) return installMissingPlugins(instance, next, previous);
  // Adapters may reorder the list between commits. Only the host knows install order.
  const host = instance.getPluginHost();
  const mounted = new Map<string, GridPlugin>();
  for (const plugin of previous.values()) {
    const actual = registrations(instance).get(plugin) ?? plugin;
    mounted.set(actual.name, actual);
  }
  for (const name of host.getPluginNames().reverse()) {
    const plugin = mounted.get(name);
    if (plugin) host.remove(plugin);
  }
  return installMissingPlugins(instance, next, new Map());
}
