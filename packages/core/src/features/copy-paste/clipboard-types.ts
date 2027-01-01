import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';

export interface ClipboardCellEdit {
  readonly row: number;
  readonly col: number;
  readonly value: any;
}

/**
 * Clipboard manager options
 */
export interface ClipboardManagerOptions {
  /**
   * Event emitter for grid events
   */
  events?: EventEmitter<GridEvents>;
  toSourceCell?: (row: number, col: number) => { row: number; col: number };

  /**
   * Callback to get cell value
   */
  getValue: (row: number, col: number) => any;

  /**
   * Callback to set cell value
   */
  setValue: (row: number, col: number, value: any) => void;

  /**
   * Optional batch callback invoked once per paste/cut gesture.
   * Allows routing an entire clipboard gesture through one engine/undo batch.
   */
  setBatch?: (edits: ReadonlyArray<ClipboardCellEdit>, kind: 'paste' | 'cut') => void;

  /**
   * Callback to delete cell value
   */
  deleteValue?: (row: number, col: number) => void;

  /**
   * Include headers in copy
   * @default false
   */
  includeHeaders?: boolean;

  /**
   * Callback to get column header
   */
  getColumnHeader?: (col: number) => string;

  /**
   * Callback to get the total row count. Used to clamp whole-row/column
   * selections (which use MAX_SAFE_INTEGER sentinels) to real bounds.
   */
  getRowCount?: () => number;

  /**
   * Callback to get the total column count. Used to clamp whole-row/column
   * selections (which use MAX_SAFE_INTEGER sentinels) to real bounds.
   */
  getColumnCount?: () => number;
}
