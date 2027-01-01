import type { CellEditor } from '../cell-editor.interface';
import type { CellRef, InvalidEditMode } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import type { CellWriteMode } from '../../plugins/editing/apply-cell-write';

/**
 * A single cell's committed change, reported to a {@link RowValidator} and in the
 * `edit:rowCommit` payload.
 */
export interface RowEditChange {
  /** Source column index of the changed cell in grid events. */
  col: number;
  /** The column's `field`, when it has one. */
  field?: string;
  oldValue: any;
  newValue: any;
}

/**
 * A row-level guard consulted before a full-row commit is written. Return a
 * string (or `false`) to block the commit and surface the message on the row;
 * return `true`/`undefined` to allow it. Wired via
 * `RowEditorManager.setRowValidator` (and `grid.editing.setRowValidator`), it
 * runs for **every** commit path — Enter, click-outside, or the programmatic API.
 */
export type RowValidator = (params: {
  row: number;
  /** The row's editors' current values, as `{ [sourceCol]: value }`. */
  values: Record<number, any>;
  /** The row's current (pre-commit) source data. */
  rowData: any;
}) => boolean | string | void;

export interface RowEditorManagerOptions {
  container: HTMLElement;
  scrollContainer?: HTMLElement;
  headerHeight?: number;
  events?: EventEmitter<GridEvents>;
  getValue: (row: number, col: number) => any;
  setValue: (row: number, col: number, value: any) => CellWriteMode | void;
  /** Commit validated edits together when the host supports transactions. */
  setValues?: (row: number, edits: readonly { col: number; value: unknown }[]) => CellWriteMode[];
  sourceCell?: (cell: CellRef) => CellRef;
  getColumn?: (col: number) => any;
  getRowData?: (row: number) => any;
  getCellElement: (row: number, col: number) => HTMLElement | null;
  /** View-column indices that are editable in this row, in visible order. */
  getEditableColumns: (row: number) => number[];
  onEditStart?: (cell: CellRef) => void;
  onEditEnd?: (cell: CellRef, cancelled: boolean) => void;
  onCommit?: (cell: CellRef, oldValue: any, newValue: any) => void;
  invalidEditMode?: InvalidEditMode;
  stopEditingWhenCellsLoseFocus?: boolean;
}

/** One open editor within the row being edited. */
export interface RowEditSlot {
  col: number;
  column: any;
  editor: CellEditor;
  container: HTMLElement;
  originalValue: any;
  popupFrame?: number;
  isPopup: boolean;
  popupPosition: 'over' | 'under';
}

/** Mutable editing state shared by the manager and its extracted helpers. */
export interface RowEditorState {
  editingRow: number | null;
  slots: RowEditSlot[];
  positionRafId: number | null;
  clickTimer?: ReturnType<typeof setTimeout>;
}

/**
 * Everything the extracted row-editing helpers need from the manager: the
 * (resolved) options plus shared mutable state and bound DOM handlers.
 */
export interface RowEditorContext extends RowEditorManagerOptions {
  headerHeight: number;
  invalidEditMode: InvalidEditMode;
  stopEditingWhenCellsLoseFocus: boolean;
  editors: Map<string, new () => CellEditor>;
  editorPopups: Set<HTMLElement>;
  state: RowEditorState;
  getRowValidator: () => RowValidator | null;
  boundKeyDown: (event: KeyboardEvent) => void;
  boundClickOutside: (event: MouseEvent) => void;
}
