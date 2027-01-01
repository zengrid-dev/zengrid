import type { GridStore } from '../../reactive/types';
import type { SortState, FilterModel } from '../../types';
import type { GridOptions } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { ColumnModel } from '../../features/columns/column-model';
export interface HeaderPluginOptions {
  options: GridOptions;
  events: EventEmitter<GridEvents>;
  getColumnModel: () => ColumnModel | null;
}

import { resolveHeaderHeight, type HeaderCellMetadata } from './header-types';
import { ColumnVisibilityPlugin } from '../../features/columns/plugins/column-visibility';
import { updateHeaderByColumnId } from './header-rendering';
import { subscribeToColumnChanges } from './header-reactive-subscription';
export function headerBindings(
  store: GridStore,
  { options, events, getColumnModel }: HeaderPluginOptions,
  headerCells: Map<string, HeaderCellMetadata>
) {
  // Toggle a group's collapsed state and reconcile column visibility from the
  // provider. Hiding/showing columns fires the model's visibility events,
  // which re-render the headers (banners included) and the body.
  function toggleGroupCollapse(groupId: string): void {
    const provider = options.colGroupProvider;
    const model = getColumnModel();
    if (!provider?.toggleCollapse || !model) return;
    provider.toggleCollapse(groupId);

    const managed = provider.managedFields?.() ?? [];
    if (managed.length === 0) {
      store.exec('header:refresh');
      return;
    }
    const hidden = new Set(provider.hiddenFields?.() ?? []);
    const visibility = new ColumnVisibilityPlugin(model);
    model.batchUpdate(() => {
      for (const field of managed) {
        const col = model.getColumnByField(field);
        if (!col) continue;
        if (hidden.has(field)) visibility.hide(col.id);
        else visibility.show(col.id);
      }
    });
  }

  function getSortState(): SortState[] {
    try {
      return (store.get('sort.state') as SortState[]) ?? [];
    } catch {
      return [];
    }
  }

  function getFilterState(): FilterModel[] {
    try {
      return (store.get('filter.state') as FilterModel[]) ?? [];
    } catch {
      return [];
    }
  }

  function getConfig() {
    const columnModel = getColumnModel();
    if (!columnModel) return null;
    const headerContainer = store.get('dom.headerContainer') as HTMLElement | null;
    if (!headerContainer) return null;
    return {
      columnModel,
      container: headerContainer,
      eventEmitter: events,
      getSortState,
      getFilterState,
      headerHeight: resolveHeaderHeight(options),
      enableScrollSync: true,
    };
  }

  function initialize() {
    const columnModel = getColumnModel();
    if (!columnModel) return;
    const eventUnsubs: Array<() => void> = [];
    // Subscribe to column model changes
    function updateColumn(id: string) {
      const config = getConfig();
      if (config)
        updateHeaderByColumnId(id, headerCells, config.columnModel, config, config.headerHeight);
    }
    const columnSubscription = subscribeToColumnChanges(columnModel, {
      onWidthChange: updateColumn,
      onVisibilityChange: () => store.exec('header:refresh'),
      onReorderChange: () => store.exec('header:refresh'),
      onOtherChange: updateColumn,
    });

    // Setup event listeners (store unsubs for teardown)
    eventUnsubs.push(
      events.on('sort:change', () => store.exec('header:updateAll')),
      events.on('filter:change', () => store.exec('header:updateAll')),
      events.on('scroll', (payload: any) => {
        if (payload.scrollLeft !== undefined) {
          store.exec('header:syncScroll', payload.scrollLeft);
        }
      })
    );

    // Re-freeze headers when the pinned set changes live (pin/unpin).
    const colPinUnsub =
      options.colPinProvider?.subscribe?.(() => {
        store.exec('header:refresh');
      }) ?? null;

    // Re-render banners when the grouping changes (e.g. expand/collapse).
    const colGroupUnsub =
      options.colGroupProvider?.subscribe?.(() => {
        store.exec('header:refresh');
      }) ?? null;

    // Delegate banner-toggle clicks to collapse/expand a group. Bound on
    // the stable header container since the banner strip is rebuilt each
    // render.
    if (options.colGroupProvider?.toggleCollapse) {
      const headerContainer = store.get('dom.headerContainer') as HTMLElement | null;
      if (headerContainer) {
        const onGroupToggle = (e: Event) => {
          const toggle = (e.target as HTMLElement | null)?.closest?.(
            '.zg-header-group-toggle'
          ) as HTMLElement | null;
          const groupId = toggle?.dataset['groupId'];
          if (groupId) toggleGroupCollapse(groupId);
        };
        headerContainer.addEventListener('click', onGroupToggle);
        eventUnsubs.push(() => headerContainer.removeEventListener('click', onGroupToggle));
      }
    }

    return () => {
      for (const unsub of eventUnsubs) unsub();
      columnSubscription?.();
      colPinUnsub?.();
      colGroupUnsub?.();
    };
  }
  return { initialize, getConfig };
}
