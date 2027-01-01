import type { CellRef, InvalidEditMode } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { CellWriteMode } from '../../plugins/editing/apply-cell-write';
/**
 * Editor manager options
 */
export interface EditorManagerOptions {
  /**
   * Container element for editors
   */
  container: HTMLElement;

  /**
   * Scroll container element for viewport visibility checks
   */
  scrollContainer?: HTMLElement;

  /**
   * Header height in pixels (default: 40)
   */
  headerHeight?: number;

  /**
   * Event emitter for grid events
   */
  events?: EventEmitter<GridEvents>;
  sourceCell?: (cell: CellRef) => CellRef;

  /**
   * Callback to get cell value
   */
  getValue: (row: number, col: number) => any;

  /**
   * Callback to set cell value. Returns which repaint the write needs; a
   * `'skip'` (a `valueSetter` returned `false`) means nothing was written —
   * the commit then records no undo entry and emits no `edit:commit`.
   */
  setValue: (row: number, col: number, value: any) => CellWriteMode | void;

  /**
   * Callback to get column definition
   */
  getColumn?: (col: number) => any;

  /**
   * Callback to get row data
   */
  getRowData?: (row: number) => any;

  /**
   * Callback to get cell element
   */
  getCellElement: (row: number, col: number) => HTMLElement | null;

  /**
   * Callback when editing starts
   */
  onEditStart?: (cell: CellRef) => void;

  /**
   * Callback when editing ends
   */
  onEditEnd?: (cell: CellRef, cancelled: boolean) => void;

  /**
   * Callback when an edit is committed with a changed value
   */
  onCommit?: (cell: CellRef, oldValue: any, newValue: any) => void;

  /**
   * Behavior when an edit fails validation (default: 'block')
   */
  invalidEditMode?: InvalidEditMode;

  /**
   * Commit the open editor when the user clicks outside it (default: true).
   * When false, a click outside leaves the editor open — only Enter, Tab, or
   * Escape close it.
   */
  stopEditingWhenCellsLoseFocus?: boolean;
}
