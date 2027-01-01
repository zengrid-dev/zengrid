import type { CellRange, CellRef } from '../../types';
import type { SlimGridContext } from '../grid-context';
import { createViewIndexCache } from '../view-index-cache';

/**
 * Programmatic control over cell/row/column selection.
 *
 * Interactive selection (click, shift-click, ctrl-click) is wired automatically
 * by the selection plugin. This handle exposes the same state to application
 * code so a selection can be read, set, or cleared from a button, shortcut, or
 * workflow — mirroring `grid.sort` / `grid.filter` / `grid.editing`.
 *
 * **Coordinates are source (data) indices**, not view indices: a range refers to
 * the row's original position in the data you passed to `setData`, so a stored
 * selection survives sort/filter changes. (This differs from `grid.editing`,
 * which uses view coordinates.) Use `grid.rows.toSourceIndex` /
 * `toDisplayedIndex` to convert if you are working from on-screen positions.
 */
export interface SelectionApi {
  /** Every selected range, in source coordinates (empty when nothing selected). */
  getRanges(): CellRange[];

  /** The active (last-focused) cell in source coordinates, or `null`. */
  getActive(): CellRef | null;

  /**
   * Select a single cell. `additive` extends the current selection instead of
   * replacing it (honoured only in multi-selection mode).
   */
  selectCell(row: number, col: number, additive?: boolean): void;

  /** Toggle a single cell in/out of the selection. */
  toggleCell(row: number, col: number): void;

  /** Select a rectangular range of cells. */
  selectRange(
    startRow: number,
    startCol: number,
    endRow: number,
    endCol: number,
    additive?: boolean
  ): void;

  /** Select whole rows across every column. */
  selectRows(startRow: number, endRow: number, additive?: boolean): void;

  /** Select whole columns across every row. */
  selectColumns(startCol: number, endCol: number, additive?: boolean): void;

  /**
   * Select every row. Defaults to the current source row count, so
   * `grid.selection.selectAll()` needs no argument.
   */
  selectAll(rowCount?: number): void;

  /** Set the active cell without changing the selected ranges. */
  setActive(cell: CellRef | null): void;

  /** Clear the selection and the active cell. */
  clear(): void;

  /** Whether a specific cell is currently selected. */
  isSelected(row: number, col: number): boolean;

  /** Whether any cell in a row is selected. */
  isRowSelected(row: number): boolean;

  /** Whether a whole column is selected (a `selectionType: 'column'` selection). */
  isColumnSelected(col: number): boolean;

  /**
   * The source row indices covered by whole-row (`type: 'row'`) selections, in
   * ascending order. Cell/range selections are ignored.
   */
  getSelectedRows(): number[];

  /**
   * The data-column indices covered by whole-column (`type: 'column'`)
   * selections, in ascending order. Cell/range selections are ignored.
   */
  getSelectedColumns(): number[];

  /** Whether anything is selected. */
  hasSelection(): boolean;
}

export function createSelectionApi(ctx: SlimGridContext): SelectionApi {
  const viewCache = createViewIndexCache();

  function hasSelectionPlugin(): boolean {
    return ctx.pluginHost.has('selection');
  }

  function call(method: string, ...args: unknown[]): unknown {
    const fn = ctx.gridApi.getMethod('selection', method);
    return fn ? fn(...args) : undefined;
  }

  function sourceRowCount(): number {
    return (ctx.store.get('rows.count') as number | undefined) ?? ctx.state.data.length;
  }

  // Internally the active cell is tracked in VIEW coordinates (it drives the
  // on-screen highlight and keyboard-driven editing); the public contract is
  // source coordinates, so convert at the boundary.
  function activeToSource(cell: CellRef): CellRef {
    const view = ctx.store.get('rows.viewIndices') as number[] | undefined;
    return { row: view?.[cell.row] ?? cell.row, col: cell.col };
  }

  function activeToView(cell: CellRef): CellRef | null {
    const view = ctx.store.get('rows.viewIndices') as number[] | undefined;
    if (!view) return cell;
    const viewRow = viewCache.toViewIndex(cell.row, view);
    // The row is currently filtered out — there is no on-screen position to
    // point the active cell at.
    return viewRow >= 0 ? { row: viewRow, col: cell.col } : null;
  }

  return {
    getRanges(): CellRange[] {
      if (!hasSelectionPlugin()) return [];
      return (call('getRanges') as CellRange[] | undefined) ?? [];
    },

    getActive(): CellRef | null {
      if (!hasSelectionPlugin()) return null;
      const active = (call('getActive') as CellRef | null) ?? null;
      return active ? activeToSource(active) : null;
    },

    selectCell(row: number, col: number, additive?: boolean): void {
      if (!hasSelectionPlugin()) return;
      call('selectCell', row, col, additive);
    },

    toggleCell(row: number, col: number): void {
      if (!hasSelectionPlugin()) return;
      call('toggleCell', row, col);
    },

    selectRange(
      startRow: number,
      startCol: number,
      endRow: number,
      endCol: number,
      additive?: boolean
    ): void {
      if (!hasSelectionPlugin()) return;
      call('selectRange', startRow, startCol, endRow, endCol, additive);
    },

    selectRows(startRow: number, endRow: number, additive?: boolean): void {
      if (!hasSelectionPlugin()) return;
      call('selectRows', startRow, endRow, additive);
    },

    selectColumns(startCol: number, endCol: number, additive?: boolean): void {
      if (!hasSelectionPlugin()) return;
      call('selectColumns', startCol, endCol, additive);
    },

    selectAll(rowCount?: number): void {
      if (!hasSelectionPlugin()) return;
      call('selectAll', rowCount ?? sourceRowCount());
    },

    setActive(cell: CellRef | null): void {
      if (!hasSelectionPlugin()) return;
      call('setActive', cell ? activeToView(cell) : null);
    },

    clear(): void {
      if (!hasSelectionPlugin()) return;
      call('clear');
    },

    isSelected(row: number, col: number): boolean {
      if (!hasSelectionPlugin()) return false;
      return call('isSelected', row, col) === true;
    },

    isRowSelected(row: number): boolean {
      if (!hasSelectionPlugin()) return false;
      return call('isRowSelected', row) === true;
    },

    isColumnSelected(col: number): boolean {
      if (!hasSelectionPlugin()) return false;
      return call('isColumnSelected', col) === true;
    },

    getSelectedRows(): number[] {
      if (!hasSelectionPlugin()) return [];
      return (call('getSelectedRows') as number[] | undefined) ?? [];
    },

    getSelectedColumns(): number[] {
      if (!hasSelectionPlugin()) return [];
      return (call('getSelectedColumns') as number[] | undefined) ?? [];
    },

    hasSelection(): boolean {
      if (!hasSelectionPlugin()) return false;
      return call('hasSelection') === true;
    },
  };
}
