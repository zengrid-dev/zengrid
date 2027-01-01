import { effect, untracked } from '@preact/signals-core';
import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { CellRef, GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { ColumnModel } from '../../features/columns/column-model';
import { registerEditingActions, type EditingControllers } from './editing-actions';
import { attachEditingGestures } from './editing-gestures';
import { EditorManager } from '../../editing/editor-manager';
import { RowEditorManager } from '../../editing/row-editor-manager';
import { resolveTotalHeaderHeight } from '../header/header-types';
import type { GridMutationService } from '../../grid/mutation-contract.types';
import { createEditSession } from './edit-session';
import { collectCellWrites } from './cell-write-collector';

export interface EditingPluginOptions {
  options?: GridOptions;
  state?: GridState;
  container?: HTMLElement;
  events?: EventEmitter<GridEvents>;
  getColumnModel?: () => ColumnModel | null;
  getDataAccessor?: () => any;
  getMutationService?: () => GridMutationService | undefined;
  isStagedMode?: () => boolean;
  actor?: string;
}

export function createEditingPlugin(pluginOpts?: EditingPluginOptions): GridPlugin {
  return {
    name: 'editing',
    phase: 45,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      store.extend('editing.active', null as CellRef | null, 'editing', 45);

      const controls: EditingControllers = { editor: null, row: null };
      registerEditingActions(store, api, controls);
      let unwatch: (() => void) | undefined;
      const eventUnsubs: Array<() => void> = [];
      const domCleanups: Array<() => void> = [];

      store.action(
        'editing:setup',
        () => {
          if (!pluginOpts) return;
          const {
            options,
            state,
            container,
            events,
            getColumnModel,
            getDataAccessor,
            getMutationService,
            isStagedMode,
          } = pluginOpts;
          if (!options || !state || !container || !events) return;

          const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
          if (!scrollContainer) return;

          if (controls.session) return;
          const fullRow = options.editing?.editType === 'fullRow';
          const isStaged = (): boolean => isStagedMode?.() ?? options.dataMode === 'backend';

          const edit = createEditSession(store, pluginOpts, options, state);
          controls.session = edit;

          // Shared cell callbacks, used by whichever manager is active.
          let anchor: CellRef | null = null;
          const commonManagerOptions = {
            container,
            scrollContainer,
            events,
            headerHeight: resolveTotalHeaderHeight(options),
            invalidEditMode: options.editing?.invalidEditMode,
            stopEditingWhenCellsLoseFocus: options.editing?.stopEditingWhenCellsLoseFocus,
            ...edit,
            onEditStart: (cell: CellRef) => {
              unwatch?.();
              unwatch = effect(() => {
                store.getUnphased('rows.viewIndices');
                store.getUnphased('column.viewByData');
                untracked(reposition);
              });
              anchor = cell;
              state.editingCell = cell;
              store.exec('rendering:refreshSelectionClasses');
            },
            onEditEnd: () => {
              unwatch?.();
              unwatch = undefined;
              anchor = null;
              edit.end();
              state.editingCell = null;
              store.set('editing.active', null);
              store.exec('rendering:refreshSelectionClasses');
            },
            onCommit: (cell: CellRef, oldValue: any, newValue: any) => {
              if (getMutationService?.()) return;
              if (!store.hasAction('undoRedo:recordCellEdit')) return;
              const { row: dataRow, col: dataCol } = edit.sourceCell(cell);
              store.exec(
                'undoRedo:recordCellEdit',
                dataRow,
                dataCol,
                oldValue,
                newValue,
                (srcRow: number, srcCol: number, val: any) => {
                  const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
                  const viewRow = viewIndices ? viewIndices.indexOf(srcRow) : srcRow;
                  const rowData = state.data[srcRow];
                  const column = options.columns?.[srcCol];
                  const writeRes = collectCellWrites({
                    rowData,
                    dataCol: srcCol,
                    column,
                    value: val,
                    columns: options.columns,
                    oldValue: getDataAccessor?.()?.getValue(srcRow, srcCol),
                    sourceRow: srcRow,
                    staged: isStaged(),
                  });
                  if (writeRes.mode === 'skip') return;
                  writeRes.commitToArray();
                  if (writeRes.mode === 'refresh' || viewRow < 0) {
                    store.exec('rendering:refresh');
                  } else {
                    store.exec('rendering:updateCells', [{ row: viewRow, col: srcCol }]);
                  }
                }
              );
            },
          };

          if (fullRow) {
            controls.row = new RowEditorManager({
              ...commonManagerOptions,
              getEditableColumns: () => {
                const ordered = getColumnModel?.()?.getVisibleColumnsInOrder();
                const count = ordered?.length ?? options.columns?.length ?? 0;
                const cols: number[] = [];
                for (let i = 0; i < count; i++) {
                  const column = edit.getColumn(i);
                  if (column?.editable && column.editor && edit.canEdit(i)) cols.push(i);
                }
                return cols;
              },
            });
          } else if (!controls.editor) {
            controls.editor = new EditorManager(commonManagerOptions);
          }
          const reposition = () => {
            if (!anchor) return;
            const cell = edit.displayed(anchor.row, anchor.col);
            if (
              cell &&
              (cell.row !== state.editingCell?.row || cell.col !== state.editingCell?.col)
            ) {
              state.editingCell = cell;
              store.exec('rendering:refreshSelectionClasses');
            }
            (controls.row ?? controls.editor)?.updateEditorPosition?.();
          };
          eventUnsubs.push(events.on('scroll', reposition));
          eventUnsubs.push(events.on('viewport:resized' as keyof GridEvents, reposition));

          attachEditingGestures(
            store,
            options,
            state,
            container,
            scrollContainer,
            (i) => getColumnModel?.()?.getVisibleColumnsInOrder()?.[i]?.dataIndex ?? i,
            (i) => getMutationService?.()?.coords.columnBindings?.slot(i) !== null,
            domCleanups
          );
        },
        'editing'
      );

      return {
        teardown: [
          () => {
            for (const unsub of eventUnsubs) unsub();
            eventUnsubs.length = 0;
            for (const cleanup of domCleanups) cleanup();
            domCleanups.length = 0;
            (controls.row ?? controls.editor)?.destroy?.();
            controls.session?.end();
            unwatch?.();
            controls.session = undefined;
            controls.editor = null;
            controls.row = null;
          },
        ],
      };
    },
  };
}
