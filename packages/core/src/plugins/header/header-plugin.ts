import { registerHeaderApi } from './header-api';
import type { GridPlugin, PluginDisposable, GridStore, GridApi } from '../../reactive/types';
import type { HeaderRenderer } from '../../rendering/headers/header-renderer.interface';
import type { HeaderCellMetadata } from './header-types';
import { resolveHeaderHeight, resolveColumnGroupLevels } from './header-types';
import { HeaderRendererRegistry } from '../../rendering/headers/header-registry';
import { registerDefaultRenderers } from './header-registry-setup';
import {
  createHeaderCellsContainer,
  destroyHeaders,
  syncHorizontalScroll,
  syncPinnedHeaders,
  renderColumnGroups,
  syncGroupScroll,
} from './header-dom-operations';
import { renderAllHeaders, updateHeaderByIndex, updateAllHeaders } from './header-rendering';
import { headerBindings } from './header-bindings';

import type { HeaderPluginOptions } from './header-bindings';
export type { HeaderPluginOptions } from './header-bindings';
/**
 * HeaderPlugin - Manages grid header lifecycle and rendering.
 *
 * Replaces the legacy HeaderManager class. Coordinates header rendering,
 * scroll sync, and reactive column updates through the plugin system.
 */
export function createHeaderPlugin(opts: HeaderPluginOptions): GridPlugin {
  return {
    name: 'header',
    phase: 70,
    dependencies: ['core', 'dom', 'column'],
    setup(store: GridStore, api: GridApi): PluginDisposable {
      const { getColumnModel, options } = opts;

      const registry = new HeaderRendererRegistry();
      const headerCells = new Map<string, HeaderCellMetadata>();
      let headerCellsContainer: HTMLElement | null = null;
      let headerGroupsContainer: HTMLElement | null = null;
      let lastScrollLeft = 0;

      // Leaf-header row height; grouped-header banners add `levels` rows on top.
      let headerHeight = resolveHeaderHeight(options);
      const groupLevels = resolveColumnGroupLevels(options);

      // Draw the grouped-header banners at the current scroll offset.
      function paintGroups(scrollLeft: number): void {
        if (!headerGroupsContainer) return;
        renderColumnGroups(
          headerGroupsContainer,
          getColumnModel(),
          options.colGroupProvider,
          headerHeight,
          scrollLeft
        );
      }

      // Freeze the pinned header cells at the current scroll offset. No-op unless
      // a `colPinProvider` is configured. Uses the body scroll container's width so
      // the right band lines up with the frozen body cells (which exclude the
      // vertical scrollbar).
      function freezePinnedHeaders(scrollLeft: number): void {
        lastScrollLeft = scrollLeft;
        if (!options.colPinProvider) return;
        const columnModel = getColumnModel();
        const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
        const viewportWidth = scrollContainer?.clientWidth ?? 0;
        syncPinnedHeaders(
          headerCells,
          columnModel,
          options.colPinProvider,
          scrollLeft,
          viewportWidth
        );
      }

      // Register default renderers
      registerDefaultRenderers(registry);

      const { initialize, getConfig } = headerBindings(store, opts, headerCells);
      let unbind: (() => void) | undefined;
      // --- Actions ---

      store.action(
        'header:initialize',
        () => {
          unbind?.();
          unbind = initialize();
        },
        'header'
      );

      store.action(
        'header:render',
        () => {
          headerHeight = resolveHeaderHeight(options);
          const groupsHeight = headerHeight * groupLevels;
          const config = getConfig();
          if (!config) return;

          const previous = headerCellsContainer;
          destroyHeaders(headerCells, previous);

          const containers = createHeaderCellsContainer(
            config.container,
            headerHeight,
            groupsHeight
          );
          headerCellsContainer = containers.cells;
          headerGroupsContainer = containers.groups;

          // Render all headers
          renderAllHeaders(
            config.columnModel,
            headerCellsContainer,
            headerCells,
            registry,
            config,
            headerHeight
          );

          if (previous && store.hasAction('column:rebindHeader')) {
            store.exec('column:rebindHeader', previous, headerCellsContainer);
          }
          paintGroups(lastScrollLeft);

          // A fresh render re-creates the cell elements, so re-apply freezing.
          freezePinnedHeaders(lastScrollLeft);
        },
        'header'
      );

      store.action(
        'header:update',
        (columnIndex: number) => {
          const config = getConfig();
          if (!config) return;
          updateHeaderByIndex(columnIndex, config.columnModel, headerCells, config, headerHeight);
        },
        'header'
      );

      store.action(
        'header:updateAll',
        () => {
          const config = getConfig();
          if (!config) return;
          updateAllHeaders(headerCells, config.columnModel, config, headerHeight);
        },
        'header'
      );

      store.action(
        'header:refresh',
        () => {
          store.exec('header:render');
        },
        'header'
      );

      store.action(
        'header:registerRenderer',
        (name: string, renderer: HeaderRenderer) => {
          registry.register(name, () => renderer);
        },
        'header'
      );

      store.action(
        'header:syncScroll',
        (scrollLeft: number) => {
          syncHorizontalScroll(headerCellsContainer, scrollLeft);
          syncGroupScroll(headerGroupsContainer, scrollLeft);
          freezePinnedHeaders(scrollLeft);
          lastScrollLeft = scrollLeft;
        },
        'header'
      );

      registerHeaderApi(
        store,
        api,
        () => headerHeight,
        () => headerCellsContainer
      );
      return {
        teardown: [
          () => {
            unbind?.();
            destroyHeaders(headerCells, headerCellsContainer);
            headerCells.clear();
            headerCellsContainer = null;
          },
        ],
      };
    },
  };
}
