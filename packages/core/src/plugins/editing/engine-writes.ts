import type { RowId } from '@zengrid/engine';
import type { GridCellMutation, GridMutationService } from '../../grid/mutation-contract.types';
import type { UndoRedoArrayPatch } from '../undo-redo/undo-redo-plugin';
import type { CollectedCellWrite } from './cell-write-collector';

export function toEngineMutations(
  writes: readonly CollectedCellWrite[],
  sourceRow: number,
  rowId: RowId | null,
  mutations: GridMutationService
): { engineMutations: GridCellMutation[]; arrayPatches: UndoRedoArrayPatch[] } {
  const engineMutations: GridCellMutation[] = [];
  const arrayPatches: UndoRedoArrayPatch[] = [];
  for (const w of writes) {
    const field = w.field || mutations.coords.resolveField(w.dataCol);
    engineMutations.push({
      ...(rowId !== null ? { rowId } : { sourceRow }),
      sourceRow,
      col: w.dataCol,
      field,
      value: w.newValue,
      baseValue: w.oldValue,
    });
    arrayPatches.push({
      rowId,
      sourceRow,
      dataCol: w.slot ?? w.dataCol,
      field,
      oldValue: w.oldValue,
      newValue: w.newValue,
    });
  }
  return { engineMutations, arrayPatches };
}
