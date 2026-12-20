import type { CellRef } from '../types';

/**
 * Cell editor interface
 *
 * Defines the contract for all cell editors.
 * Editors handle the lifecycle of editing a cell value.
 */
export interface CellEditor<T = any> {
  /**
   * Initialize the editor
   * @param container - Container element for the editor
   * @param value - Initial value
   * @param params - Edit parameters
   */
  init(container: HTMLElement, value: T, params: EditorParams): void;

  /**
   * Get the current value from the editor
   * @returns Current editor value
   */
  getValue(): T;

  /**
   * Set focus on the editor input
   */
  focus(): void;

  /**
   * Destroy the editor and cleanup
   */
  destroy(): void;

  /**
   * Check if current value is valid
   * @returns Validation result
   */
  isValid?(): boolean | ValidationResult;

  /**
   * Handle key events (optional)
   * @param event - Keyboard event
   * @returns True if handled, false to propagate
   */
  onKeyDown?(event: KeyboardEvent): boolean;

  /**
   * Render the editor as a floating popup instead of clamped to the cell box.
   * A popup editor is positioned relative to the cell (see
   * {@link getPopupPosition}) and sizes to its own content, so editors larger
   * than the cell (dropdowns, dialogs, multi-line panels) aren't cropped.
   * A column can also opt in declaratively via `ColumnDef.editorPopup`.
   * @returns `true` to render as a popup
   */
  isPopup?(): boolean;

  /**
   * Where a popup editor sits relative to the cell: `'over'` starts at the
   * cell's top-left (covering it); `'under'` sits directly below. The manager
   * flips it above the cell when `'under'` would overflow the viewport.
   * Ignored unless {@link isPopup} (or `ColumnDef.editorPopup`) is on.
   * @default 'over'
   */
  getPopupPosition?(): 'over' | 'under';

  /**
   * Veto opening the editor. Called once after {@link init}; return `true` to
   * abort the edit before the editor is shown (e.g. the cell isn't eligible
   * given the row's state). The editor is destroyed and no `edit:start` fires.
   */
  isCancelBeforeStart?(): boolean;

  /**
   * Veto committing the edit. Called on commit after validation passes and the
   * value is read; return `true` to discard the edit and revert the cell (as if
   * Escape was pressed), so the editor can reject its own final value.
   */
  isCancelAfterEnd?(): boolean;
}

/**
 * Parameters passed to editor initialization
 */
export interface EditorParams {
  /**
   * Cell being edited
   */
  cell: CellRef;

  /**
   * Column definition
   */
  column?: any;

  /**
   * Row data
   */
  rowData?: any;

  /**
   * Callback when editing is complete
   */
  onComplete?: (value: any, cancelled: boolean) => void;

  /**
   * Callback when value changes
   */
  onChange?: (value: any) => void;

  /**
   * Custom editor options
   */
  options?: Record<string, any>;

  /**
   * Register a popup element to prevent click-outside close
   */
  registerPopup?: (element: HTMLElement) => void;

  /**
   * Unregister a popup element
   */
  unregisterPopup?: (element: HTMLElement) => void;

  /**
   * Scroll container for popup scroll handling (grid's scroll container)
   */
  scrollContainer?: HTMLElement;

  /**
   * Where to place the caret when the editor opens.
   * - `'all'`: select the whole value so typing replaces it (default, used when
   *   opening an existing value via double-click / Enter).
   * - `'end'`: place the caret at the end so typing appends — used for
   *   type-to-edit, where the first character is already the seeded value.
   */
  initialSelection?: 'all' | 'end';

  /**
   * Whether the editor should commit when its input loses focus (blur).
   * Mirrors the grid's `editing.stopEditingWhenCellsLoseFocus`. When `false`,
   * the editor stays open on blur and only closes on Enter/Tab/Escape.
   * @default true
   */
  stopEditingOnBlur?: boolean;
}

/**
 * Validation result
 */
export interface ValidationResult {
  /**
   * Whether value is valid
   */
  valid: boolean;

  /**
   * Error message if invalid
   */
  message?: string;
}

/**
 * Editor factory function type
 */
export type EditorFactory<T = any> = (params: EditorParams) => CellEditor<T>;
