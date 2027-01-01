import { applyModels } from './models';
import { Zengrid } from '../grid/grid-core';
import { captureGridView } from '../grid/grid-view';
import { createGridExtensions } from '../grid/grid-extensions';
import type { GridEvents } from '../events';
import type { GridOptions } from '../types';
import { EVENT_PROP_MAP } from './event-map';
import { buildGridOptions, isFrontendMode, snapshotSyncOptions } from './options';
import { ownRows } from './rows';
import { buildPluginRefMap, installMissingPlugins, type SyncedState } from './sync';
import type { ZenGridProps } from './types';

export interface Mounted {
  grid: Zengrid;
  synced: SyncedState;
  extensions: ReturnType<typeof createGridExtensions>;
  dispose: () => void;
}

const structural = [
  'enableSelection',
  'enableMultiSelection',
  'selectionType',
  'enableKeyboardNavigation',
  'enableColumnDrag',
  'enableColumnResize',
  'autoResize',
  'colPinProvider',
  'pinProvider',
  'colGroupProvider',
  'instanceId',
  'schema',
  'dataPageSize',
  'dataMaxPages',
] as const satisfies readonly (keyof GridOptions)[];

export function needsReplacement(synced: SyncedState, props: ZenGridProps) {
  return requiresGridReplacement(synced.options, buildGridOptions(props));
}

export function requiresGridReplacement(prev: Partial<GridOptions>, next: Partial<GridOptions>) {
  return (
    isFrontendMode({ options: prev }) !== isFrontendMode({ options: next }) ||
    (prev.dataMode === 'backend') !== (next.dataMode === 'backend') ||
    structural.some((key) => prev[key] !== next[key]) ||
    !!prev.pagination?.enabled !== !!next.pagination?.enabled ||
    !!prev.getRowId !== !!next.getRowId ||
    !!prev.getRowVersion !== !!next.getRowVersion ||
    !!(prev.infiniteScrolling?.enabled && prev.onLoadMoreRows) !==
      !!(next.infiniteScrolling?.enabled && next.onLoadMoreRows)
  );
}

export function preserve({ grid, synced }: Mounted, props: ZenGridProps) {
  if (!isFrontendMode(props) || grid.getDataMode() !== 'frontend' || synced.data !== props.data)
    return;
  return {
    rows: grid.getStore().get('rows.raw') as unknown[][],
    restore: captureGridView(grid),
  };
}

export function createGrid(
  container: HTMLElement,
  latest: { current: ZenGridProps },
  models: { applying: boolean; reconcile: () => void },
  connect: (grid: Zengrid) => () => void,
  saved?: ReturnType<typeof preserve>
): Mounted {
  const props = latest.current;
  const options = buildGridOptions(props);
  const plugins = props.plugins ?? [];
  const pluginRefs = buildPluginRefMap(plugins);
  const grid = new Zengrid(container, { ...options, autoRender: false });
  const extensions = createGridExtensions(grid);
  const cleanup: Array<() => void> = [() => grid.destroy(), extensions.dispose];
  function dispose() {
    let failure: unknown;
    while (cleanup.length) {
      try {
        cleanup.pop()!();
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure) throw failure;
  }
  try {
    for (const [event, key] of Object.entries(EVENT_PROP_MAP)) {
      grid.on(event as keyof GridEvents, (payload: unknown) => {
        const current = latest.current;
        const controlled =
          (event === 'sort:change' && current.sortState) ||
          (event === 'filter:change' && current.filterState) ||
          (event === 'selection:change' && current.selection);
        if (controlled) {
          if (models.applying) return;
          models.reconcile();
        }
        const handler = latest.current[key as keyof ZenGridProps];
        if (typeof handler === 'function') (handler as (value: unknown) => void)(payload);
      });
    }
    cleanup.push(grid.onEngineChange((e) => latest.current.onEngineChange?.(e)));
    cleanup.push(grid.onDataReplace((e) => latest.current.onDataReplace?.(e)));
    installMissingPlugins(grid, plugins, new Map());
    cleanup.unshift(connect(grid));
    const rows = props.data ?? props.defaultData;
    if (isFrontendMode(props) && (saved || rows || options.infiniteScrolling?.enabled))
      grid.setData(saved?.rows ?? ownRows(rows ?? []));
    grid.render();
    saved?.restore(grid);
    applyModels(grid, props);
    extensions.update(props.extensions);
    props.onReady?.(grid);
    return {
      grid,
      extensions,
      dispose,
      synced: {
        pluginRefs,
        options: snapshotSyncOptions(props),
        columns: options.columns,
        data: props.data,
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
