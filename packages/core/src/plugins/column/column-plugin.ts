import type { GridPlugin, GridStore, GridApi } from '../../reactive/types';
import type { GridOptions } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { DataAccessor } from '../../data/data-accessor/data-accessor.interface';
import type { VirtualScroller } from '../../rendering/virtual-scroller';
import { ColumnModel } from '../../features/columns/column-model';
import type { ColumnConstraints } from '../../features/column-resize';
import { ColumnDragManager } from '../../features/column-drag';
import { ColumnReorderPlugin } from '../../features/columns/plugins/column-reorder';
import { registerColumnApi } from './register-column-api';
import { createColumnResize, seedColumnWidths, setColumnWidth } from './column-resize';
import { subscribeToColumnLayout } from './column-layout-subscription';

export interface ColumnPluginOptions {
  options: GridOptions;
  events: EventEmitter<GridEvents>;
  getDataAccessor: () => DataAccessor | null;
}

/** Own the column model and bind its interactions to the current header. */
export function createColumnPlugin(opts: ColumnPluginOptions): GridPlugin {
  return {
    name: 'column',
    phase: 60,
    dependencies: ['core', 'dom', 'rendering'],
    setup(store: GridStore, api: GridApi) {
      const { options, events } = opts;
      let model: ColumnModel | null = null;
      let unsubscribe: (() => void) | undefined;
      let resize: ReturnType<typeof createColumnResize> | undefined;
      let drag: ColumnDragManager | undefined;
      let resizeHost: HTMLElement | undefined;
      let dragHost: HTMLElement | undefined;
      const lockedColumns = new Set<string>();
      const getScroller = (): VirtualScroller | undefined =>
        api.getMethod('rendering', 'getScroller')?.();

      function initResize(): void {
        resize?.destroy();
        const scroller = getScroller();
        resize = scroller ? createColumnResize(model, scroller, store, opts) : undefined;
        if (resizeHost) resize?.manager.attach(resizeHost);
      }

      function initDrag(): void {
        if (!model) return;
        drag?.destroy();
        const container = store.get('dom.scrollContainer') as HTMLElement | null;
        drag = new ColumnDragManager(
          {
            columnModel: model,
            events,
            getScrollLeft: () => container?.scrollLeft ?? 0,
            getHeaderCell: (id) =>
              Array.from(dragHost?.querySelectorAll<HTMLElement>('[data-column-id]') ?? []).find(
                (cell) => cell.dataset['columnId'] === id
              ) ?? null,
            lockedColumns,
            ...options.columnDrag,
          },
          new ColumnReorderPlugin(model)
        );
        if (dragHost) drag.attach(dragHost);
      }

      store.extend('column.model', null, 'column', 60);
      store.extend('column.viewByData', undefined, 'column', 60);
      store.action(
        'column:setup',
        () => {
          const definitions = seedColumnWidths(options.columns ?? [], options.colWidth);
          if (model) {
            // Keep the model identity used by the scroller, header and lifecycle handlers.
            model.replaceDefinitions(definitions);
          } else if (definitions.length) {
            model = new ColumnModel(definitions);
            store.set('column.model', model);
            unsubscribe = subscribeToColumnLayout(model, store, () => resize?.refreshColumns());
          }
          lockedColumns.clear();
          model?.getColumns().forEach(({ id, definition }) => {
            if (definition.reorderable === false) lockedColumns.add(id);
          });
        },
        'column'
      );

      // A structural header refresh replaces its DOM node. Leave custom hosts intact.
      store.action(
        'column:rebindHeader',
        (previous: HTMLElement, next: HTMLElement) => {
          if (resizeHost === previous) {
            resizeHost = next;
            initResize();
          }
          if (dragHost === previous) store.exec('column:attachDrag', next);
        },
        'column'
      );

      store.action('column:initResize', initResize, 'column');
      store.action(
        'column:attachResize',
        (el: HTMLElement) => {
          resizeHost = el;
          resize?.manager.attach(el);
        },
        'column'
      );
      store.action(
        'column:detachResize',
        () => {
          resizeHost = undefined;
          resize?.manager.detach();
        },
        'column'
      );
      store.action('column:initDrag', initDrag, 'column');
      store.action(
        'column:attachDrag',
        (el: HTMLElement) => {
          if (dragHost === el) return;
          drag?.detach();
          dragHost = el;
          drag?.attach(el);
        },
        'column'
      );
      store.action(
        'column:detachDrag',
        () => {
          dragHost = undefined;
          drag?.detach();
        },
        'column'
      );

      store.action(
        'column:resizeColumn',
        (col: number, width: number) => {
          const scroller = getScroller();
          if (!scroller) return;
          const oldWidth = scroller.getColWidth(col);
          setColumnWidth(model, scroller, store, col, width);
          const newWidth = scroller.getColWidth(col);
          if (oldWidth !== newWidth)
            events.emit('column:resize', { column: col, oldWidth, newWidth });
          options.onColumnWidthsChange?.(
            Array.from({ length: scroller.colCount }, (_, index) => scroller.getColWidth(index))
          );
        },
        'column'
      );
      store.action('column:autoFit', (col: number) => resize?.manager.autoFitColumn(col), 'column');
      store.action(
        'column:autoFitAll',
        () => {
          const fit = () => resize?.manager.autoFitAllColumns();
          if (model) model.batchUpdate(fit);
          else fit();
        },
        'column'
      );
      store.action(
        'column:setConstraints',
        (col: number, constraints: ColumnConstraints) => {
          if (!model) return resize?.manager.setColumnConstraints(col, constraints);
          const state = model.getVisibleColumnsInOrder()[col];
          if (state) model.setConstraints(state.id, constraints);
        },
        'column'
      );
      store.action('column:updateResizeHandles', () => resize?.manager.updateHandles(), 'column');
      registerColumnApi(
        store,
        api,
        () => model,
        () => drag?.isDragging() ?? false
      );
      return {
        teardown: [
          () => {
            unsubscribe?.();
            resize?.destroy();
            drag?.destroy();
            model?.destroy();
            resize = undefined;
            drag = undefined;
            resizeHost = undefined;
            dragHost = undefined;
            model = null;
          },
        ],
      };
    },
  };
}
