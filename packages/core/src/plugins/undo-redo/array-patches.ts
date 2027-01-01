import { prepareRowWrite } from '../../data/data-accessor/row-snapshot';
import type { RowId } from '@zengrid/engine';
import type { GridCoordinateResolver } from '../../grid/mutation-contract.types';

export interface UndoRedoArrayPatch {
  readonly rowId: RowId | null;
  readonly sourceRow: number;
  readonly dataCol: number;
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
}

/**
 * Caller arrays may have been replaced since capture. Resolve both axes at
 * replay time, skipping removed fields and getters without physical slots.
 */
export function replayArrayPatches(
  data: unknown[][],
  coords: GridCoordinateResolver,
  patches: readonly UndoRedoArrayPatch[],
  direction: 'undo' | 'redo'
): void {
  const ordered = direction === 'undo' ? [...patches].reverse() : patches;
  for (const p of ordered) {
    const row = p.rowId !== null ? coords.resolveSourceRowById(p.rowId) : p.sourceRow;
    if (row === undefined || row < 0 || row >= data.length || !Array.isArray(data[row])) continue;
    let slot: number | null = p.dataCol;
    if (coords.columnBindings) {
      const index = coords.resolveColumnIndex(p.field);
      if (index < 0 || coords.resolveField(index) !== p.field) continue;
      slot = coords.columnBindings.slot(index);
    }
    if (slot === null || Object.isFrozen(data[row])) continue;
    prepareRowWrite(data, row);
    data[row][slot] = direction === 'undo' ? p.oldValue : p.newValue;
  }
}
