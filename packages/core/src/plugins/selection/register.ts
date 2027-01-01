import type { GridStore, GridApi } from '../../reactive/types';
import type { CellRef } from '../../types';
import type { SelectionManager } from '../../features/selection';
export function registerSelectionApi(store: GridStore, api: GridApi, mgr: SelectionManager) {
  api.register('selection', {
    selectCell: (row: number, col: number, additive?: boolean) =>
      store.exec('selection:selectCell', row, col, additive),
    toggleCell: (row: number, col: number) => store.exec('selection:toggleCell', row, col),
    selectRange: (
      startRow: number,
      startCol: number,
      endRow: number,
      endCol: number,
      additive?: boolean
    ) => store.exec('selection:selectRange', startRow, startCol, endRow, endCol, additive),
    selectRows: (startRow: number, endRow: number, additive?: boolean) =>
      store.exec('selection:selectRows', startRow, endRow, additive),
    selectColumns: (startCol: number, endCol: number, additive?: boolean) =>
      store.exec('selection:selectColumns', startCol, endCol, additive),
    clear: () => store.exec('selection:clear'),
    selectAll: (rowCount: number) => store.exec('selection:selectAll', rowCount),
    setActive: (cell: CellRef | null) => store.exec('selection:setActive', cell),
    getRanges: () => store.get('selection.ranges'),
    getActive: () => store.get('selection.active'),
    isSelected: (row: number, col: number) => mgr.isSelected(row, col),
    isRowSelected: (row: number) => mgr.isRowSelected(row),
    isColumnSelected: (col: number) => mgr.isColumnSelected(col),
    getSelectedRows: () => mgr.getSelectedRows(),
    getSelectedColumns: () => mgr.getSelectedColumns(),
    hasSelection: () => mgr.hasSelection(),
  });
}
