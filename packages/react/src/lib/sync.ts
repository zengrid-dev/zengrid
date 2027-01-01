import type { GridOptions, GridPlugin, Zengrid } from '@zengrid/core';
import { getEffectiveColumns, isFrontendMode, snapshotSyncOptions } from './options';
import type { ZenGridProps } from './types';

export interface SyncedState {
  data: ZenGridProps['data'];
  columns: ZenGridProps['columns'];
  options: Record<string, unknown>;
  pluginRefs: Map<string, GridPlugin>;
}

/** Builds a name -> plugin reference map for addition/removal/replacement checks. */
export function buildPluginRefMap(plugins: readonly GridPlugin[]): Map<string, GridPlugin> {
  const map = new Map<string, GridPlugin>();
  for (const plugin of plugins) {
    map.set(plugin.name, plugin);
  }
  return map;
}

/**
 * Returns true when a plugin was removed or replaced by a different object
 * reference under the same name. Because `@zengrid/core` `PluginHost` has no
 * unregister API, removals and replacements require a lifecycle-safe remount.
 */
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
  plugins: readonly GridPlugin[]
): string[] {
  const host = instance.getPluginHost();
  const installed: string[] = [];
  for (const plugin of plugins) {
    if (!host.has(plugin.name)) {
      instance.usePlugin(plugin);
      installed.push(plugin.name);
    }
  }
  return installed;
}

/**
 * Synchronizes changed props into a live `Zengrid` instance in order:
 * plugins -> data (frontend mode only) -> columns & options (including
 * `undefined` resets). Returns the updated `SyncedState`.
 */
export function syncGridProps(
  instance: Zengrid,
  synced: SyncedState,
  currentProps: ZenGridProps
): SyncedState {
  const nextPlugins = currentProps.plugins ?? [];
  const addedPlugins = installMissingPlugins(instance, nextPlugins);
  const nextRefs = buildPluginRefMap(nextPlugins);

  const data = currentProps.data;
  const columns = getEffectiveColumns(currentProps);
  const options = snapshotSyncOptions(currentProps);

  let dataUpdated = false;
  if (isFrontendMode(currentProps) && data !== synced.data) {
    if (Array.isArray(data)) {
      instance.setData(data);
      dataUpdated = true;
    } else if (data === undefined && synced.data !== undefined) {
      instance.setData([]);
      dataUpdated = true;
    }
  }

  const optionChanges: Partial<GridOptions> = {};
  let hasOptionChanges = false;

  if (!Object.is(columns, synced.columns)) {
    optionChanges.columns = columns;
    hasOptionChanges = true;
  }

  const allOptionKeys = new Set([...Object.keys(synced.options), ...Object.keys(options)]);
  for (const key of allOptionKeys) {
    const nextValue = options[key];
    if (!Object.is(nextValue, synced.options[key])) {
      (optionChanges as Record<string, unknown>)[key] = nextValue;
      hasOptionChanges = true;
    }
  }

  if (hasOptionChanges) {
    instance.updateOptions(optionChanges);
  } else if (addedPlugins.length > 0 && !dataUpdated) {
    instance.refresh();
  }

  return {
    data,
    columns,
    options,
    pluginRefs: nextRefs,
  };
}
