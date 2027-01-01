import { prepareRowWrite } from '../../data/data-accessor/row-snapshot';
import type { AutofillApplyResult, AutofillGridApplyOptions } from './autofill-manager';
import type { GridCellMutation } from '../../grid/mutation-contract.types';
import { commitBatch } from '../../plugins/editing/commit-batch';
import { collectCellWrites, toEngineMutations } from '../../plugins/editing/cell-write-collector';
import type { UndoRedoArrayPatch } from '../../plugins/undo-redo/undo-redo-plugin';

export function applyAutofill(opts: AutofillGridApplyOptions): AutofillApplyResult {
  const {
    targets,
    columns,
    data,
    getValue,
    mapViewRowToSource,
    mapViewColToData,
    mutations,
    staged = false,
    actor = 'user',
    onBatch,
  } = opts;

  const engineMutations: GridCellMutation[] = [];
  const arrayPatches: UndoRedoArrayPatch[] = [];
  const arrayCommits: Array<() => void> = [];
  let appliedCount = 0;
  let skippedCount = 0;

  for (const t of targets) {
    const sourceRow = mapViewRowToSource
      ? mapViewRowToSource(t.viewRow)
      : mutations
        ? mutations.coords.viewToSourceRow(t.viewRow)
        : t.viewRow;
    const dataCol = mapViewColToData ? mapViewColToData(t.viewCol) : t.viewCol;
    const column = columns?.[dataCol];
    if (column?.editable === false || mutations?.coords.columnBindings?.slot(dataCol) === null) {
      skippedCount++;
      continue;
    }

    if (data && !staged) prepareRowWrite(data, sourceRow);
    const rowData = data?.[sourceRow];
    const oldValue = getValue
      ? getValue(sourceRow, dataCol)
      : Array.isArray(rowData)
        ? rowData[dataCol]
        : undefined;

    let parsedValue = t.value;
    if (column?.valueParser) {
      parsedValue = column.valueParser({
        row: sourceRow,
        field: column.field,
        newValue: t.value,
        oldValue,
        data: rowData,
      });
    }

    if (column?.validator) {
      const valid = column.validator({
        value: parsedValue,
        oldValue,
        row: sourceRow,
        col: dataCol,
        field: column.field,
        data: rowData,
      });
      if (
        valid === false ||
        typeof valid === 'string' ||
        (typeof valid === 'object' && valid !== null && valid.valid === false)
      ) {
        skippedCount++;
        continue;
      }
    }

    const res = collectCellWrites({
      rowData,
      dataCol,
      column,
      value: parsedValue,
      columns,
      oldValue,
      sourceRow,
      staged,
      bindings: mutations?.coords.columnBindings,
      resolveField: mutations ? (c) => mutations.coords.resolveField(c) : undefined,
    });
    if (res.mode === 'skip') {
      skippedCount++;
      continue;
    }

    if (mutations) {
      const rowId = mutations.coords.resolveRowId(sourceRow, 'source');
      if (rowId !== null) {
        const converted = toEngineMutations(res.writes, sourceRow, rowId, mutations);
        engineMutations.push(...converted.engineMutations);
        arrayPatches.push(...converted.arrayPatches);
      }
    }

    if (!staged) arrayCommits.push(res.commitToArray);
    appliedCount++;
  }

  const batchId = commitBatch(
    mutations,
    engineMutations,
    { origin: 'autofill', actor },
    arrayCommits,
    arrayPatches,
    onBatch
  );
  if (batchId === false) {
    return { batchId: null, appliedCount: 0, skippedCount: skippedCount + appliedCount };
  }
  return { batchId, appliedCount, skippedCount };
}
