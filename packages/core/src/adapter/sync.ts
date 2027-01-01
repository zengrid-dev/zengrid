import { buildPluginRefMap, syncPlugins } from '../grid/grid-plugins';
import { ownRows, sameRows } from './rows';
import type { GridOptions } from '../types';
import type { GridPlugin } from '../reactive/types';
import type { Zengrid } from '../grid/grid-core';
import { getEffectiveColumns, isFrontendMode, snapshotSyncOptions } from './options';
import type { ZenGridProps } from './types';

/** Mounted adapters disable autoRender. A new dataset can have the same view indices. */
export function replaceGridRows(grid: Zengrid, rows: unknown[][]) {
  grid.setData(rows);
  grid.getGridApi().getMethod('rendering', 'syncAfterPipeline')?.();
}

export interface SyncedState {
  data: ZenGridProps['data'];
  columns: ZenGridProps['columns'];
  options: Record<string, unknown>;
  pluginRefs: Map<string, GridPlugin>;
}

export {
  buildPluginRefMap,
  installMissingPlugins,
  requiresPluginRemount,
} from '../grid/grid-plugins';

/**
 * Synchronizes changed props into a live `Zengrid` instance in order:
 * plugins -> columns & options -> data (frontend mode only, including
 * `undefined` resets). Returns the updated `SyncedState`.
 */
export function syncGridProps(
  instance: Zengrid,
  synced: SyncedState,
  currentProps: ZenGridProps
): SyncedState {
  const nextPlugins = currentProps.plugins ?? [];
  const nextRefs = buildPluginRefMap(nextPlugins);
  const addedPlugins = syncPlugins(instance, synced.pluginRefs, nextPlugins);

  const data = currentProps.data;
  const columns = getEffectiveColumns(currentProps);
  const options = snapshotSyncOptions(currentProps);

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
  }
  if (
    isFrontendMode(currentProps) &&
    data !== synced.data &&
    !(instance.signals?.changes.peek().length && sameRows(data, synced.data))
  ) {
    replaceGridRows(instance, ownRows(data ?? []));
  } else if (addedPlugins.length > 0 && !hasOptionChanges) {
    instance.refresh();
  }

  return {
    data,
    columns,
    options,
    pluginRefs: nextRefs,
  };
}
