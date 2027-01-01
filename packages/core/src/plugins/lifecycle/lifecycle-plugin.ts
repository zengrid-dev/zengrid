import { bindHeaderCheckbox, bindSelection, renderViewport } from './viewport';
import { bindColumnInteractions } from './column-interactions';
import type { GridPlugin, PluginDisposable, GridStore, GridApi } from '../../reactive/types';
import type { GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { ColumnModel } from '../../features/columns/column-model';

export interface LifecyclePluginOptions {
  options: GridOptions;
  state: GridState;
  container: HTMLElement;
  events: EventEmitter<GridEvents>;
  getColumnModel: () => ColumnModel | null;
  getDataAccessor: () => any;
  setColumnModel: (cm: ColumnModel | null) => void;
  setSelectionChecker?: (checker: ((row: number, col: number) => boolean) | null) => void;
}

type HeaderSortInteraction = GridEvents['header:sort:click'];

export function isAdditiveHeaderSortInteraction(event: HeaderSortInteraction): boolean {
  if (typeof event.additive === 'boolean') {
    return event.additive;
  }

  return !!(
    event.nativeEvent?.shiftKey ||
    event.nativeEvent?.ctrlKey ||
    event.nativeEvent?.metaKey
  );
}

export function createLifecyclePlugin(opts: LifecyclePluginOptions): GridPlugin {
  return {
    name: 'lifecycle',
    phase: 250,
    dependencies: ['core', 'dom', 'rendering'],
    setup(store: GridStore, api: GridApi): PluginDisposable {
      const { options, container, events, setColumnModel } = opts;
      const eventUnsubs: Array<() => void> = [];
      let rendered = false;

      store.action(
        'lifecycle:render',
        () => {
          const start = performance.now();
          events.emit('render:start', { timestamp: start });
          if (!rendered) {
            const containerWidth = container.clientWidth;
            const containerHeight = container.clientHeight;

            // Setup DOM
            store.exec('dom:setup');

            // Setup column model
            store.exec('column:setup');

            // Get column model reference
            const colApi = api.getMethod('column', 'getModel');
            const columnModel: ColumnModel | null = colApi ? colApi() : null;
            setColumnModel(columnModel);

            // Initialize rendering
            store.exec('rendering:initialize', containerWidth, containerHeight);

            // Size the viewport to the initial pipeline view (e.g. first page)
            syncAfterPipeline();

            // Attach scroll + resize
            const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
            if (scrollContainer) {
              if (store.hasAction('scroll:attach')) store.exec('scroll:attach', scrollContainer);
              if (options.autoResize !== false && store.hasAction('resize:attach'))
                store.exec('resize:attach', scrollContainer, containerWidth, containerHeight);
            }

            bindColumnInteractions(store, api, opts);

            if (scrollContainer) bindSelection(store, api, opts, scrollContainer, eventUnsubs);

            // Sort header click handler
            eventUnsubs.push(
              events.on('header:sort:click', (event: HeaderSortInteraction) => {
                const columnModel = opts.getColumnModel();
                let dataCol = event.columnIndex;
                if (columnModel) {
                  const orderedColumns = columnModel.getVisibleColumnsInOrder();
                  if (orderedColumns[event.columnIndex])
                    dataCol = orderedColumns[event.columnIndex].dataIndex;
                }
                store.exec('sort:toggle', dataCol, isAdditiveHeaderSortInteraction(event));
                syncAfterPipeline();
              })
            );

            // Checkbox header handler
            eventUnsubs.push(
              events.on('header:checkbox:change', (event: any) => {
                if (!store.hasAction('selection:clear')) return;
                if (event.action === 'select-all')
                  store.exec('selection:selectAll', options.rowCount);
                else store.exec('selection:clear');
              })
            );

            // Viewport resize handler
            eventUnsubs.push(
              events.on('viewport:resized' as any, () => {
                store.exec('rendering:updateScroller');
                store.exec('rendering:refresh');
              })
            );

            // Scroll viewport handler
            eventUnsubs.push(
              events.on('scroll', (payload: any) => {
                if (store.hasAction('viewport:updateRange') && payload.visibleRange) {
                  store.exec('viewport:updateRange', payload.visibleRange);
                }
              })
            );

            // Filter UI
            if (store.hasAction('filterUI:attach')) {
              store.exec('filterUI:attach', container, events);
            }

            // Infinite scroll
            if (store.hasAction('infiniteScroll:setup')) {
              store.exec('infiniteScroll:setup');
            }

            // Editing
            store.exec('editing:setup');

            // Keyboard navigation
            if (store.hasAction('keyboard:setup')) {
              store.exec('keyboard:setup');
            }

            // Clipboard (copy/cut/paste)
            if (store.hasAction('clipboard:setup')) {
              store.exec('clipboard:setup');
            }

            rendered = true;
          }

          renderViewport(store, api, opts);
          const timestamp = performance.now();
          events.emit('render:end', { timestamp, duration: timestamp - start });
        },
        'lifecycle'
      );

      store.action(
        'lifecycle:bindColumns',
        () => {
          const model = api.getMethod('column', 'getModel')?.();
          if (!rendered || !model || opts.getColumnModel()) return;
          setColumnModel(model);
          store.exec('dom:createHeaderContainer');
          store.exec('rendering:clearCache');
          store.exec('rendering:updateScroller');
          bindColumnInteractions(store, api, opts);
        },
        'lifecycle'
      );

      // Delegate to the single shared viewport-sync implementation in the
      // rendering plugin so sort, pagination, and init stay in lockstep.
      function syncAfterPipeline(): void {
        store.exec('rendering:syncAfterPipeline');
      }

      store.action('lifecycle:syncAfterPipeline', () => syncAfterPipeline(), 'lifecycle');

      bindHeaderCheckbox(store, opts);
      api.register('lifecycle', {
        render: () => store.exec('lifecycle:render'),
        syncAfterPipeline: () => store.exec('lifecycle:syncAfterPipeline'),
        updateHeaderCheckbox: () => store.exec('lifecycle:updateHeaderCheckbox'),
        isRendered: () => rendered,
      });

      return {
        teardown: [
          () => {
            for (const unsub of eventUnsubs) unsub();
            eventUnsubs.length = 0;
          },
        ],
      };
    },
  };
}
