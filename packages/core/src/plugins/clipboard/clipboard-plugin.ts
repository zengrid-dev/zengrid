import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { CellRange, CellRef, GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { GridCellMutation, GridMutationService } from '../../grid/mutation-contract.types';
import type { UndoRedoArrayPatch } from '../undo-redo/undo-redo-plugin';
import {
  ClipboardManager,
  type ClipboardCellEdit,
} from '../../features/copy-paste/clipboard-manager';
import { isEditableTarget } from '../keyboard/keyboard-nav-utils';
import { commitBatch } from '../editing/commit-batch';
import { collectCellWrites, toEngineMutations } from '../editing/cell-write-collector';

export interface ClipboardPluginOptions {
  options?: GridOptions;
  state?: GridState;
  container?: HTMLElement;
  events?: EventEmitter<GridEvents>;
  getColumnModel?: () => any;
  getDataAccessor?: () => any;
  getMutationService?: () => GridMutationService | undefined;
  isStagedMode?: () => boolean;
  actor?: string;
}

/**
 * Coalesce sorted view rows sharing the same column span into contiguous
 * CellRange runs (avoids emitting 100k+ single-row objects on Ctrl+A).
 */
function coalesceViewRuns(
  viewRows: number[],
  startCol: number,
  endCol: number
): CellRange[] {
  if (viewRows.length === 0) return [];
  viewRows.sort((a, b) => a - b);
  const runs: CellRange[] = [];
  let runStart = viewRows[0];
  let runEnd = viewRows[0];
  for (let i = 1; i < viewRows.length; i++) {
    const r = viewRows[i];
    if (r === runEnd + 1) {
      runEnd = r;
    } else if (r > runEnd) {
      runs.push({ startRow: runStart, startCol, endRow: runEnd, endCol });
      runStart = r;
      runEnd = r;
    }
  }
  runs.push({ startRow: runStart, startCol, endRow: runEnd, endCol });
  return runs;
}

/**
 * ClipboardPlugin - Wires copy/cut/paste (Ctrl/Cmd+C/X/V) through the shared
 * edit/mutation pipeline with one batch per gesture and accurate view↔source mapping.
 */
export function createClipboardPlugin(pluginOpts?: ClipboardPluginOptions): GridPlugin {
  return {
    name: 'clipboard',
    phase: 47,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      const domCleanups: Array<() => void> = [];
      let manager: ClipboardManager | null = null;
      const actor = pluginOpts?.actor ?? 'user';

      const getMutations = (): GridMutationService | undefined =>
        pluginOpts?.getMutationService?.();
      const isStaged = (): boolean =>
        pluginOpts?.isStagedMode?.() ?? pluginOpts?.options?.dataMode === 'backend';

      const mapViewRowToDataRow = (viewRow: number): number => {
        const mutations = getMutations();
        if (mutations) return mutations.coords.viewToSourceRow(viewRow);
        const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
        return viewIndices?.[viewRow] ?? viewRow;
      };

      const mapDataRowToViewRow = (dataRow: number): number => {
        const mutations = getMutations();
        if (mutations) return mutations.coords.sourceToViewRow(dataRow);
        const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
        if (!viewIndices) return dataRow;
        return viewIndices.indexOf(dataRow);
      };

      const mapViewColToDataCol = (viewCol: number): number => {
        const columnModel = pluginOpts?.getColumnModel?.();
        if (!columnModel) return viewCol;
        const ordered = columnModel.getVisibleColumnsInOrder();
        return ordered?.[viewCol]?.dataIndex ?? viewCol;
      };

      function applyBatch(edits: ReadonlyArray<ClipboardCellEdit>, _kind: 'paste' | 'cut'): void {
        const state = pluginOpts?.state;
        const options = pluginOpts?.options;
        if (!state || edits.length === 0) return;

        const mutations = getMutations();
        const staged = isStaged();
        const engineMutations: GridCellMutation[] = [];
        const arrayPatches: UndoRedoArrayPatch[] = [];
        const arrayCommits: Array<() => void> = [];
        const dirtyCells: CellRef[] = [];
        let needsFullRefresh = false;

        for (const edit of edits) {
          const dataRow = mapViewRowToDataRow(edit.row);
          const dataCol = mapViewColToDataCol(edit.col);
          const column = options?.columns?.[dataCol];
          if (column?.editable === false || mutations?.coords.columnBindings?.slot(dataCol) === null) continue;

          const rowData = state.data[dataRow];
          const oldValue = pluginOpts?.getDataAccessor?.()?.getValue(dataRow, dataCol);

          let parsedValue = edit.value;
          if (column?.valueParser) {
            parsedValue = column.valueParser({
              row: dataRow,
              field: column.field,
              newValue: edit.value,
              oldValue,
              data: rowData,
            });
          }

          if (column?.validator) {
            const valid = column.validator({
              value: parsedValue,
              oldValue,
              row: dataRow,
              col: dataCol,
              field: column.field,
              data: rowData,
            });
            if (
              valid === false ||
              typeof valid === 'string' ||
              (typeof valid === 'object' && valid !== null && valid.valid === false)
            ) {
              continue;
            }
          }

          const res = collectCellWrites({
            rowData, dataCol,
            column,
            value: parsedValue,
            columns: options?.columns,
            oldValue,
            sourceRow: dataRow,
            staged,
            bindings: mutations?.coords.columnBindings,
            resolveField: mutations ? (c) => mutations.coords.resolveField(c) : undefined,
          });
          if (res.mode === 'skip') continue;

          if (mutations) {
            const rowId = mutations.coords.resolveRowId(dataRow, 'source');
            if (rowId !== null) {
              const converted = toEngineMutations(res.writes, dataRow, rowId, mutations);
              engineMutations.push(...converted.engineMutations);
              arrayPatches.push(...converted.arrayPatches);
            }
          }

          if (!staged) arrayCommits.push(res.commitToArray);
          if (res.mode === 'refresh') needsFullRefresh = true;
          else dirtyCells.push({ row: edit.row, col: edit.col });
        }

        const batch = commitBatch(mutations, engineMutations, { origin: 'paste', actor },
          arrayCommits, arrayPatches, (id, patches) => {
            if (store.hasAction('undoRedo:registerEngineBatch')) {
              store.exec('undoRedo:registerEngineBatch', id, patches);
            }
          });
        if (batch === false) return;

        if (needsFullRefresh || dirtyCells.length > 64) {
          if (store.hasAction('rendering:refresh')) store.exec('rendering:refresh');
        } else if (dirtyCells.length > 0 && store.hasAction('rendering:updateCells')) {
          store.exec('rendering:updateCells', dirtyCells);
        }
      }

      function getManager(): ClipboardManager {
        if (manager) return manager;
        manager = new ClipboardManager({
          events: pluginOpts?.events,
          getValue: (row, col) => {
            const dataRow = mapViewRowToDataRow(row);
            const dataCol = mapViewColToDataCol(col);
            return pluginOpts?.getDataAccessor?.()?.getValue(dataRow, dataCol);
          },
          setValue: (row, col, value) => applyBatch([{ row, col, value }], 'paste'),
          setBatch: applyBatch,
          getRowCount: () => {
            const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
            if (viewIndices) return viewIndices.length;
            return pluginOpts?.state?.data?.length ?? 0;
          },
          getColumnCount: () => {
            const columnModel = pluginOpts?.getColumnModel?.();
            const ordered = columnModel?.getVisibleColumnsInOrder?.();
            return ordered?.length ?? pluginOpts?.options?.columns?.length ?? 0;
          },
        });
        return manager;
      }

      function currentRanges(): CellRange[] {
        const ranges = store.get('selection.ranges') as CellRange[] | undefined;
        if (ranges && ranges.length > 0) {
          const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
          if (!viewIndices) return ranges;
          const viewRanges: CellRange[] = [];
          for (const r of ranges) {
            const mappedRows: number[] = [];
            for (let dataRow = r.startRow; dataRow <= r.endRow; dataRow++) {
              const viewRow = mapDataRowToViewRow(dataRow);
              if (viewRow >= 0) mappedRows.push(viewRow);
            }
            viewRanges.push(...coalesceViewRuns(mappedRows, r.startCol, r.endCol));
          }
          return viewRanges;
        }
        const active =
          (store.get('selection.active') as CellRef | null) ?? pluginOpts?.state?.activeCell;
        if (active) {
          return [{ startRow: active.row, startCol: active.col, endRow: active.row, endCol: active.col }];
        }
        return [];
      }

      function pasteTarget(): CellRef | null {
        const active =
          (store.get('selection.active') as CellRef | null) ?? pluginOpts?.state?.activeCell;
        if (active) return active;
        const ranges = store.get('selection.ranges') as CellRange[] | undefined;
        if (ranges && ranges.length > 0) {
          const viewRow = mapDataRowToViewRow(ranges[0].startRow);
          if (viewRow < 0) return null;
          return { row: viewRow, col: ranges[0].startCol };
        }
        return null;
      }

      const handleKeyDown = (event: KeyboardEvent): void => {
        const state = pluginOpts?.state;
        if (!state || state.editingCell) return;
        if (!(event.ctrlKey || event.metaKey)) return;
        if (isEditableTarget(event.target)) return;

        const key = event.key.toLowerCase();
        if (key === 'c') {
          const ranges = currentRanges();
          if (ranges.length === 0) return;
          event.preventDefault();
          void getManager().copy(ranges);
        } else if (key === 'x') {
          const ranges = currentRanges();
          if (ranges.length === 0) return;
          event.preventDefault();
          void getManager().cut(ranges);
        } else if (key === 'v') {
          const target = pasteTarget();
          if (!target) return;
          event.preventDefault();
          void getManager().paste(target.row, target.col);
        }
      };

      store.action(
        'clipboard:setup',
        () => {
          const container = pluginOpts?.container;
          if (!container) return;
          container.addEventListener('keydown', handleKeyDown);
          domCleanups.push(() => container.removeEventListener('keydown', handleKeyDown));
        },
        'clipboard'
      );

      api.register('clipboard', {
        copy: () => getManager().copy(currentRanges()),
        cut: () => getManager().cut(currentRanges()),
        paste: () => {
          const target = pasteTarget();
          return target ? getManager().paste(target.row, target.col) : Promise.resolve();
        },
      });

      return { teardown: [() => domCleanups.forEach((fn) => fn())] };
    },
  };
}
