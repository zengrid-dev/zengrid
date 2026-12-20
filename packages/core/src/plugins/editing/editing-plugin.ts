import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { CellRef, GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { ColumnModel } from '../../features/columns/column-model';
import type { RowValidator } from '../../editing/row-editor-manager';
import { EditorManager } from '../../editing/editor-manager';
import { RowEditorManager } from '../../editing/row-editor-manager';
import { resolveHeaderHeight } from '../header/header-types';
import { applyCellWrite } from './apply-cell-write';
import type { CellWriteMode } from './apply-cell-write';

export interface EditingPluginOptions {
  options?: GridOptions;
  state?: GridState;
  container?: HTMLElement;
  events?: EventEmitter<GridEvents>;
  getColumnModel?: () => ColumnModel | null;
  getDataAccessor?: () => any;
}

export function createEditingPlugin(pluginOpts?: EditingPluginOptions): GridPlugin {
  return {
    name: 'editing',
    phase: 45,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      store.extend('editing.active', null as CellRef | null, 'editing', 45);

      // In `editType: 'fullRow'` a RowEditorManager drives a whole row of editors;
      // otherwise the single-cell EditorManager is used. Exactly one is created.
      let editorManager: any = null;
      let rowManager: RowEditorManager | null = null;
      let fullRow = false;
      const eventUnsubs: Array<() => void> = [];
      const domCleanups: Array<() => void> = [];

      // The manager (single-cell or row) currently owning editing.
      const activeManager = (): any => rowManager ?? editorManager;

      store.action(
        'editing:bind',
        (mgr: any) => {
          editorManager = mgr;
        },
        'editing'
      );

      store.action(
        'editing:setup',
        () => {
          if (!pluginOpts) return;
          const { options, state, container, events, getColumnModel, getDataAccessor } = pluginOpts;
          if (!options || !state || !container || !events) return;

          const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
          if (!scrollContainer) return;

          fullRow = options.editing?.editType === 'fullRow';

          const mapViewRowToDataRow = (viewRow: number): number => {
            const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
            return viewIndices?.[viewRow] ?? viewRow;
          };

          const mapViewColToDataCol = (viewCol: number): number => {
            const columnModel = getColumnModel?.();
            if (!columnModel) return viewCol;
            const orderedColumns = columnModel.getVisibleColumnsInOrder();
            return orderedColumns?.[viewCol]?.dataIndex ?? viewCol;
          };

          const setCellValue = (row: number, col: number, value: any): CellWriteMode => {
            const dataRow = mapViewRowToDataRow(row);
            const dataCol = mapViewColToDataCol(col);
            const rowData = state.data[dataRow];
            const column = options.columns?.[dataCol];

            // A column can own its save via `valueSetter` (side effect, or writing
            // sibling columns through the helper); otherwise write positionally.
            // The mode is handed back to the caller so a 'skip' (valueSetter
            // returned false) records no undo entry and emits no edit:commit.
            const mode = applyCellWrite({
              rowData,
              dataCol,
              column,
              value,
              columns: options.columns,
              oldValue: column?.valueSetter
                ? getDataAccessor?.()?.getValue(dataRow, dataCol)
                : undefined,
              row,
            });

            if (mode === 'skip') return mode;
            // A cross-column write can shift any visible cell, so repaint;
            // a single-cell write only needs the edited cell refreshed.
            if (mode === 'refresh') store.exec('rendering:refresh');
            else store.exec('rendering:updateCells', [{ row, col }]);
            return mode;
          };

          // Shared cell callbacks, used by whichever manager is active.
          const commonManagerOptions = {
            container,
            scrollContainer,
            events,
            headerHeight: resolveHeaderHeight(options),
            invalidEditMode: options.editing?.invalidEditMode,
            stopEditingWhenCellsLoseFocus: options.editing?.stopEditingWhenCellsLoseFocus,
            getValue: (row: number, col: number) => {
              const dataRow = mapViewRowToDataRow(row);
              const dataCol = mapViewColToDataCol(col);
              return getDataAccessor?.()?.getValue(dataRow, dataCol);
            },
            setValue: setCellValue,
            getColumn: (col: number) => {
              const dataCol = mapViewColToDataCol(col);
              return options.columns?.[dataCol];
            },
            getRowData: (row: number) => {
              const dataRow = mapViewRowToDataRow(row);
              return state.data[dataRow];
            },
            getCellElement: (row: number, col: number) =>
              container.querySelector(
                `.zg-cell[data-row="${row}"][data-col="${col}"]`
              ) as HTMLElement | null,
            onEditStart: (cell: CellRef) => {
              state.editingCell = cell;
              store.exec('rendering:refreshSelectionClasses');
            },
            onEditEnd: () => {
              state.editingCell = null;
              store.set('editing.active', null as any);
              store.exec('rendering:refreshSelectionClasses');
            },
            onCommit: (cell: CellRef, oldValue: any, newValue: any) => {
              if (!store.hasAction('undoRedo:recordCellEdit')) return;
              store.exec(
                'undoRedo:recordCellEdit',
                cell.row,
                cell.col,
                oldValue,
                newValue,
                setCellValue
              );
            },
          };

          if (fullRow) {
            if (!rowManager) {
              // The row's editable view-columns, in visible order.
              const getEditableColumns = (): number[] => {
                const columnModel = getColumnModel?.();
                const ordered = columnModel?.getVisibleColumnsInOrder?.() ?? null;
                const count = ordered?.length ?? options.columns?.length ?? 0;
                const cols: number[] = [];
                for (let viewCol = 0; viewCol < count; viewCol++) {
                  const dataCol = mapViewColToDataCol(viewCol);
                  const column = options.columns?.[dataCol];
                  if (column?.editable && column.editor) cols.push(viewCol);
                }
                return cols;
              };

              rowManager = new RowEditorManager({
                ...commonManagerOptions,
                getEditableColumns,
              });

              eventUnsubs.push(
                events.on('scroll', () => rowManager?.updateEditorPosition())
              );
              eventUnsubs.push(
                events.on('viewport:resized' as any, () => rowManager?.updateEditorPosition())
              );
            }
          } else if (!editorManager) {
            editorManager = new EditorManager(commonManagerOptions);

            store.exec('editing:bind', editorManager);

            eventUnsubs.push(
              events.on('scroll', () => {
                editorManager?.updateEditorPosition();
              })
            );

            eventUnsubs.push(
              events.on('viewport:resized' as any, () => {
                editorManager?.updateEditorPosition();
              })
            );
          }

          // Resolve the editable column under a pointer event's cell, or null.
          const editableCellFromEvent = (
            event: MouseEvent
          ): { row: number; col: number } | null => {
            const target = event.target as HTMLElement;
            const cell = target.closest('.zg-cell[data-row][data-col]') as HTMLElement;
            if (!cell) return null;
            const row = parseInt(cell.dataset['row'] || '0', 10);
            const col = parseInt(cell.dataset['col'] || '0', 10);
            const dataCol = mapViewColToDataCol(col);
            const column = options.columns?.[dataCol];
            if (!column?.editable || !column.editor) return null;
            return { row, col };
          };

          // Dblclick to start editing
          const dblclickHandler = (event: MouseEvent) => {
            const cell = editableCellFromEvent(event);
            if (!cell) return;
            event.preventDefault();
            event.stopPropagation();
            store.exec('editing:startEdit', cell);
          };
          scrollContainer.addEventListener('dblclick', dblclickHandler);
          domCleanups.push(() => scrollContainer.removeEventListener('dblclick', dblclickHandler));

          // Single click to start editing (opt-in)
          if (options.editing?.singleClick) {
            const clickHandler = (event: MouseEvent) => {
              if (state.editingCell) return;
              const cell = editableCellFromEvent(event);
              if (!cell) return;
              store.exec('editing:startEdit', cell);
            };
            scrollContainer.addEventListener('click', clickHandler);
            domCleanups.push(() => scrollContainer.removeEventListener('click', clickHandler));
          }

          // The active cell for keyboard-driven editing. `selection.active` is
          // updated by both mouse clicks and keyboard navigation, so it reflects
          // the cell the user last landed on; fall back to state.activeCell.
          const getActiveCell = (): CellRef | null =>
            (store.get('selection.active') as CellRef | null) ?? state.activeCell;

          // Keyboard: Enter opens the editor on the active cell; typing a
          // printable character opens it seeded with that character (opt-in).
          const keydownHandler = (event: KeyboardEvent) => {
            const activeCell = getActiveCell();
            if (!activeCell || state.editingCell) return;

            const dataCol = mapViewColToDataCol(activeCell.col);
            const column = options.columns?.[dataCol];
            if (!column?.editable || !column.editor) return;

            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.ctrlKey &&
              !event.metaKey
            ) {
              if (options.editing?.enterStartsEditing === false) return;
              event.preventDefault();
              event.stopPropagation();
              store.exec('editing:startEdit', activeCell);
              return;
            }

            if (
              options.editing?.typeToEdit &&
              event.key.length === 1 &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey
            ) {
              event.preventDefault();
              event.stopPropagation();
              store.exec('editing:startEdit', activeCell, event.key);
            }
          };
          container.addEventListener('keydown', keydownHandler);
          domCleanups.push(() => container.removeEventListener('keydown', keydownHandler));
        },
        'editing'
      );

      // Edit lifecycle events (edit:start/commit/cancel/end + edit:row*) are
      // emitted by the managers via the shared `events` emitter, so both
      // interactive (Enter/Tab/blur) and programmatic commits fire exactly once.
      // These actions only drive the manager and keep editing.active in sync.
      store.action(
        'editing:startEdit',
        (cell: CellRef, initialValue?: any) => {
          if (store.get('editing.active')) return;
          if (fullRow) {
            if (!rowManager) return;
            rowManager.startRowEdit(cell.row, cell.col, initialValue);
          } else {
            if (!editorManager) return;
            editorManager.startEdit(cell, initialValue);
          }
          // Only mark editing active if an editor actually opened. The edit can
          // bail without firing onEditStart/onEditEnd — a cell editor vetoing via
          // isCancelBeforeStart(), or a full row with no editable cells — and
          // setting editing.active anyway would leave the flag stuck (nothing
          // clears it), blocking every future edit. Suppress only when the manager
          // *reports* it isn't editing; a manager without isEditing() (e.g. a bound
          // stub) keeps the prior optimistic behavior.
          if (activeManager()?.isEditing?.() !== false) store.set('editing.active', cell);
        },
        'editing'
      );

      store.action(
        'editing:commitEdit',
        () => {
          if (!store.get('editing.active')) return;
          if (fullRow) {
            rowManager?.commitRowEdit();
            // A blocked commit (invalid cell or a vetoing row validator) leaves
            // the row open — keep editing.active so a later Save/Enter can retry.
            if (!rowManager?.isEditing()) store.set('editing.active', null);
          } else {
            editorManager?.commitEdit?.();
            store.set('editing.active', null);
          }
        },
        'editing'
      );

      store.action(
        'editing:cancelEdit',
        () => {
          if (fullRow) rowManager?.cancelRowEdit();
          else editorManager?.cancelEdit?.();
          store.set('editing.active', null);
        },
        'editing'
      );

      // Full-row-specific actions (no-ops outside fullRow mode).
      store.action(
        'editing:startRowEdit',
        (row: number, focusCol?: number, initialValue?: any) => {
          if (!fullRow || !rowManager) return;
          if (store.get('editing.active')) return;
          rowManager.startRowEdit(row, focusCol, initialValue);
          // Only mark active if the row actually opened (it bails with no
          // editable cells); otherwise editing.active would stick and block edits.
          if (rowManager.isEditing()) {
            store.set('editing.active', { row, col: focusCol ?? 0 } as CellRef);
          }
        },
        'editing'
      );

      store.action(
        'editing:stopRowEdit',
        (cancel?: boolean) => {
          if (!fullRow || !rowManager) return;
          if (cancel) rowManager.cancelRowEdit();
          else rowManager.commitRowEdit();
          // Cancel always closes; a commit may be blocked and stay open.
          if (!rowManager.isEditing()) store.set('editing.active', null);
        },
        'editing'
      );

      store.action(
        'editing:setRowValidator',
        (fn: RowValidator | null) => {
          rowManager?.setRowValidator(fn);
        },
        'editing'
      );

      api.register('editing', {
        startEdit: (cell: CellRef, initialValue?: any) =>
          store.exec('editing:startEdit', cell, initialValue),
        commitEdit: (value?: any) => store.exec('editing:commitEdit', value),
        cancelEdit: () => store.exec('editing:cancelEdit'),
        getActive: () => store.get('editing.active'),
        isEditing: () => store.get('editing.active') !== null,
        startRowEdit: (row: number, focusCol?: number) =>
          store.exec('editing:startRowEdit', row, focusCol),
        stopRowEdit: (cancel?: boolean) => store.exec('editing:stopRowEdit', cancel),
        isEditingRow: () => rowManager?.isEditing() ?? false,
        getEditingRow: () => rowManager?.getEditingRow() ?? null,
        setRowValidator: (fn: RowValidator | null) =>
          store.exec('editing:setRowValidator', fn),
        bind: (mgr: any) => store.exec('editing:bind', mgr),
        setup: () => store.exec('editing:setup'),
      });

      return {
        teardown: [
          () => {
            for (const unsub of eventUnsubs) unsub();
            eventUnsubs.length = 0;
            for (const cleanup of domCleanups) cleanup();
            domCleanups.length = 0;
            activeManager()?.destroy();
            editorManager = null;
            rowManager = null;
          },
        ],
      };
    },
  };
}
