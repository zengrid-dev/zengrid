import { prepareRowWrite } from '../../data/data-accessor/row-snapshot';
import type { GridStore } from '../../reactive/types';
import type { CellRef } from '../../types';
import type { ClipboardPluginOptions } from './clipboard-plugin';
import type { ClipboardCellEdit } from '../../features/copy-paste/clipboard-manager';
import type { GridCellMutation, GridMutationService } from '../../grid/mutation-contract.types';
import type { UndoRedoArrayPatch } from '../undo-redo/undo-redo-plugin';
import { commitBatch } from '../editing/commit-batch';
import { collectCellWrites, toEngineMutations } from '../editing/cell-write-collector';

export function createClipboardBatch(store: GridStore, pluginOpts?: ClipboardPluginOptions) {
  const actor = pluginOpts?.actor ?? 'user';

  const getMutations = (): GridMutationService | undefined => pluginOpts?.getMutationService?.();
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
      if (column?.editable === false || mutations?.coords.columnBindings?.slot(dataCol) === null)
        continue;

      if (!staged) prepareRowWrite(state.data, dataRow);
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
        rowData,
        dataCol,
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

    const batch = commitBatch(
      mutations,
      engineMutations,
      { origin: 'paste', actor },
      arrayCommits,
      arrayPatches,
      (id, patches) => {
        if (store.hasAction('undoRedo:registerEngineBatch')) {
          store.exec('undoRedo:registerEngineBatch', id, patches);
        }
      }
    );
    if (batch === false) return;

    if (needsFullRefresh || dirtyCells.length > 64) {
      if (store.hasAction('rendering:refresh')) store.exec('rendering:refresh');
    } else if (dirtyCells.length > 0 && store.hasAction('rendering:updateCells')) {
      store.exec('rendering:updateCells', dirtyCells);
    }
  }

  return { applyBatch, mapDataRowToViewRow, mapViewRowToDataRow, mapViewColToDataCol };
}
