/**
 * Column definition types
 */

import type { HeaderConfig } from './header';
import type { CellRenderer } from '../rendering/renderers';
import type { CellEditor, ValidationResult } from '../editing/cell-editor.interface';
import type { CellOverflowConfig } from './grid';
import type { CellClassValue, CellStyleValue, CellStyleParams } from '../rendering/cell-style/cell-style';
import type { FilterCondition, FilterOperator } from './filter';

/**
 * Per-column configuration for the built-in filter popup. Refines which
 * operators the popup offers and which one it opens on, without changing the
 * underlying filter engine (which still matches any operator).
 */
export interface ColumnFilterParams {
  /**
   * Restrict and order the operators shown in the popup's dropdown. Entries are
   * matched against the type's built-in operator set (see {@link ColumnDef.filterType});
   * unknown operators are ignored, and an empty result falls back to the full set.
   */
  filterOptions?: FilterOperator[];
  /**
   * The operator the popup pre-selects for a fresh, empty condition. Must be one
   * of the offered operators (after {@link filterOptions} is applied); ignored
   * otherwise.
   */
  defaultOption?: FilterOperator;
  /**
   * Match this column's text operators with exact case. Defaults to `false` —
   * text comparisons (`contains`, `equals`, `startsWith`, …) ignore case. Only
   * affects text matching; number/date columns are unaffected.
   */
  caseSensitive?: boolean;
}

/**
 * Context handed to a {@link ColumnDef.filterComponent} factory when the column's
 * filter popup opens. The factory renders a custom body (e.g. a checkbox value
 * list) in place of the default condition rows; the popup keeps its own header
 * and Apply/Clear footer.
 */
export interface FilterComponentContext {
  /** The column whose filter popup is opening. */
  columnDef: ColumnDef;
  /** The data-column index this popup filters. */
  dataCol: number;
  /**
   * The conditions currently applied to this column (empty when none), so the
   * body can restore its state — e.g. re-check the values of an `in` condition.
   */
  existing: FilterCondition[];
  /**
   * The column's raw value in every source row (unfiltered), for building a
   * value list. Read lazily — call it when the body mounts.
   */
  getValues: () => unknown[];
  /** Close the popup without applying (e.g. from a custom control). */
  close: () => void;
}

/**
 * A custom filter body mounted inside the column's filter popup. The popup's
 * Apply button calls {@link getConditions}; returning `null` (or an empty array)
 * clears the column filter, otherwise the conditions are applied OR-combined.
 */
export interface FilterComponentInstance {
  /** The body element inserted into the popup. */
  element: HTMLElement;
  /** Read the body's current selection as filter conditions, or `null` to clear. */
  getConditions: () => FilterCondition[] | null;
  /** Tear down listeners/portals when the popup closes. */
  destroy?: () => void;
}

/**
 * Builds a {@link FilterComponentInstance} for a column's filter popup. Set on
 * {@link ColumnDef.filterComponent}. Declarative hook only —
 * `@zengrid/enterprise`'s `setFilter()` provides a license-gated checkbox value
 * list on top of it.
 */
export type FilterComponentFactory = (ctx: FilterComponentContext) => FilterComponentInstance;

/**
 * Arguments to a column's `valueGetter` — the current row plus a helper to read
 * sibling fields, so a column can derive its value from the rest of the row.
 */
export interface ValueGetterParams {
  /** Display row index. */
  row: number;
  /** This column's field. */
  field: string;
  /** The raw source row (as passed to `setData`). */
  data: unknown;
  /** Read another column's value in this row by its `field`. */
  getValue: (field: string) => unknown;
}

/**
 * Arguments to a column's `valueParser` — everything needed to turn what the
 * editor produced (usually the typed string) into the value your data holds.
 */
export interface ValueParserParams {
  /** Display row index. */
  row: number;
  /** This column's field. */
  field: string;
  /** The raw value the editor returned on commit (typically a string). */
  newValue: unknown;
  /** The cell's value before the edit. */
  oldValue: unknown;
  /** The raw source row (as passed to `setData`). */
  data: unknown;
}

/**
 * Arguments to a column's `valueSetter` — the committed value plus a helper to
 * write sibling columns, so a column can own how (and where) an edit is saved.
 */
export interface ValueSetterParams {
  /** Display row index. */
  row: number;
  /** This column's field. */
  field: string;
  /** The value being committed (already run through any `valueParser`). */
  newValue: unknown;
  /** The cell's value before the edit. */
  oldValue: unknown;
  /** The source row to mutate. */
  data: unknown;
  /** Write another column in this same row by its `field`. */
  setValue: (field: string, value: unknown) => void;
}

/**
 * Arguments to a column's `validator` — the value being committed plus enough
 * row context to write cross-field rules. Handed to the validator on commit,
 * after any `valueParser` has run, so `value` is exactly what would be stored.
 */
export interface CellValidatorParams {
  /** The value about to be committed (already run through any `valueParser`). */
  value: unknown;
  /** The cell's value before the edit. */
  oldValue: unknown;
  /** Display row index. */
  row: number;
  /** Display column index. */
  col: number;
  /** This column's field. */
  field?: string;
  /** The row data, so a rule can read sibling columns. */
  data?: unknown;
}

/**
 * A column-level, editor-agnostic validator. Return `true` (or nothing) to
 * accept the value, or a `string` error message / `{ valid, message }` to
 * reject it. What happens on rejection follows the grid's `invalidEditMode`
 * (`'block'` keeps the editor open with the message, `'revert'` discards,
 * `'commit'` accepts but flags the cell). See {@link ColumnDef.validator}.
 */
export type CellValidatorResult = boolean | string | ValidationResult;
export type CellValidator = (params: CellValidatorParams) => CellValidatorResult;

/**
 * Column definition
 */
export interface ColumnDef {
  id?: string; // Unique identifier for the column (auto-generated if not provided)
  field: string;
  /**
   * Header configuration
   * - string: Simple text header (backward compatible)
   * - HeaderConfig: Full configuration object
   */
  header: string | HeaderConfig;
  width?: number;
  /**
   * Horizontal alignment for this column's header and body cells.
   * Applies to the default renderers; custom renderers may override.
   * @default 'left'
   */
  align?: 'left' | 'center' | 'right';
  /**
   * Renderer configuration
   * - string: Renderer name registered in RendererRegistry (e.g., 'text', 'checkbox')
   * - CellRenderer: Direct renderer instance for custom behavior
   */
  renderer?: string | CellRenderer;
  sortable?: boolean;
  editable?: boolean;
  /**
   * Editor configuration
   * - string: Editor name registered in EditorManager (e.g., 'text', 'date')
   * - class: a `CellEditor` constructor — a **fresh** editor is created for each
   *   edit (the recommended way to supply a custom edit component)
   * - CellEditor: a ready-made instance reused across edits (simple cases)
   */
  editor?: string | CellEditor<any> | (new () => CellEditor<any>);
  editorOptions?: any; // Options passed to editor
  /**
   * Render this column's editor as a floating popup instead of an inline box
   * clamped to the cell. The editor sizes to its own content and is positioned
   * relative to the cell (see {@link editorPopupPosition}) — use it for editors
   * bigger than the cell. Equivalent to the editor returning `true` from
   * `CellEditor.isPopup()`; the declarative flag wins when both are set.
   */
  editorPopup?: boolean;
  /**
   * Where a popup editor sits relative to the cell: `'over'` (default) covers
   * the cell starting at its top-left; `'under'` sits directly below it. Only
   * applies when {@link editorPopup} (or the editor's `isPopup()`) is on.
   * @default 'over'
   */
  editorPopupPosition?: 'over' | 'under';
  filterable?: boolean;
  /**
   * Data type of this column's filter, driving which operators the filter popup
   * offers and how typed input is parsed. `'text'` (default) → substring/equality
   * operators; `'number'` → comparison + range (Greater than, Between, …) with
   * numeric input; `'bigint'` → the numeric comparison set but parsed to `BigInt`
   * so 64-bit+ IDs (stored as bigint, number, or numeric string) compare without
   * `Number()` precision loss; `'date'` → date comparisons with a date input.
   * Only affects the built-in filter UI; the filter engine matches any operator
   * regardless.
   */
  filterType?: 'text' | 'number' | 'bigint' | 'date';
  /**
   * Fine-tune this column's filter popup: which operators it offers and which
   * one it opens on. See {@link ColumnFilterParams}.
   */
  filterParams?: ColumnFilterParams;
  /**
   * Replace this column's filter popup body with a custom component — the popup
   * keeps its header and Apply/Clear footer, but the condition rows are swapped
   * for the element the factory returns, and Apply reads its
   * {@link FilterComponentInstance.getConditions}. Declarative hook only;
   * `@zengrid/enterprise`'s `setFilter()` builds a license-gated value-list body
   * (a checkbox Set Filter) on top of it.
   */
  filterComponent?: FilterComponentFactory;
  resizable?: boolean; // Enable resize for this column (default: true)
  reorderable?: boolean; // Enable drag-to-reorder for this column (default: true)
  minWidth?: number; // Minimum width constraint
  maxWidth?: number; // Maximum width constraint

  /**
   * Freeze this column to the left or right edge so it stays in view while the
   * other columns scroll horizontally. Declarative marker only — it does nothing
   * on its own; a `colPinProvider` (see `@zengrid/enterprise`'s `columnPinning()`)
   * must be set on the grid to read it and drive the frozen layout.
   */
  pinned?: 'left' | 'right' | null;

  /**
   * Derive this column's displayed value from the row instead of reading it
   * positionally from the data — e.g. a `total` from `price × quantity`. When set,
   * the grid calls this instead of the positional lookup. Declarative hook only;
   * `@zengrid/enterprise`'s `calculatedColumn()` builds a license-gated one.
   */
  valueGetter?: (params: ValueGetterParams) => unknown;

  /**
   * Transform the value an editor commits before it is written to the row —
   * e.g. parse a typed `"1,250"` string into the number `1250`, uppercase a
   * code, or map a label back to an id. Runs once on commit, after validation
   * passes and before the value is stored; whatever it returns becomes the new
   * cell value (and the `edit:commit` event's `newValue`). Return `oldValue` to
   * reject the edit. Community.
   *
   * @example
   * valueParser: ({ newValue }) => Number(String(newValue).replace(/[^0-9.-]/g, ''))
   */
  valueParser?: (params: ValueParserParams) => unknown;

  /**
   * Validate a committed edit before it is stored — an editor-agnostic gate that
   * runs on **any** editor for this column, after `valueParser`, with the whole
   * row in scope so cross-field rules are easy. Return `true` (or nothing) to
   * accept, or a message `string` / `{ valid, message }` to reject. Rejection is
   * handled per the grid's `editing.invalidEditMode`: `'block'` (default) keeps
   * the editor open with the message, `'revert'` restores the old value, and
   * `'commit'` writes the value but flags the cell `.zg-cell-invalid`. The
   * editor's own `isValid()` still runs first. Community; `@zengrid/enterprise`'s
   * `cellValidation()` builds a license-gated rule library on top of this.
   *
   * @example
   * validator: ({ value }) => value > 0 || 'Must be positive'
   */
  validator?: CellValidator;

  /**
   * Take over how a committed edit is saved into the row instead of the default
   * positional write — e.g. persist a side effect, or update sibling columns via
   * the `setValue(field, value)` helper. Runs on commit, after `valueParser`.
   * Mutate `params.data` (or call `params.setValue`) yourself; return `false` to
   * signal nothing changed (the grid skips the refresh). Community.
   *
   * @example
   * valueSetter: ({ newValue, setValue }) => {
   *   setValue('mrr', Math.round(newValue / 12)); // derive a sibling column
   *   setValue('revenue', newValue);
   * }
   */
  valueSetter?: (params: ValueSetterParams) => boolean | void;

  /**
   * CSS class(es) added to this column's body cells. A plain string/array applies
   * to every cell; a callback is evaluated per cell for value-driven styling.
   * Classes hook into your stylesheet — target `.zg-cell.your-class`. Community.
   *
   * @example
   * cellClass: ({ value }) => (value < 0 ? 'negative' : null)
   */
  cellClass?: CellClassValue | ((params: CellStyleParams) => CellClassValue);

  /**
   * Inline styles set on this column's body cells. A plain object applies to every
   * cell; a callback is evaluated per cell. Keys may be camelCase
   * (`backgroundColor`) or kebab-case (`background-color`); custom properties
   * (`--x`) pass through as-is. Inline styles win over classes and the theme.
   * Community.
   *
   * @example
   * cellStyle: ({ value }) => (value < 0 ? { color: '#e5484d' } : null)
   */
  cellStyle?: CellStyleValue | ((params: CellStyleParams) => CellStyleValue);

  /**
   * Cell overflow configuration for this column
   * Overrides global cellOverflow setting from GridOptions
   */
  overflow?: CellOverflowConfig;

  /**
   * Enable auto-height for this column's cells
   * When true, rows will be measured and expanded to fit content in this column
   * Only applies when rowHeightMode is 'hybrid' or 'auto'
   *
   * Use cases:
   * - Columns with ChipRenderer that might wrap
   * - Multi-line text content
   * - Dynamic content that varies in height
   *
   * @default false
   */
  autoHeight?: boolean;

  /**
   * @deprecated Use autoHeight instead
   * Whether this column's content affects row height calculation
   * Only relevant when rowHeightMode is 'content-aware'
   * @default false
   */
  affectsRowHeight?: boolean;

  /**
   * Row spanning: merge this column's cell at `rowIndex` with the following rows
   * into a single tall cell. Return the number of rows the cell should span
   * (1 = no span). Typically used to group runs of a repeated value.
   *
   * Called once per anchor row within the rendered window only, so it stays fast
   * at large row counts. Rows covered by an anchor above are not rendered.
   *
   * @example
   * rowSpan: ({ value, rowIndex, getValue }) => {
   *   let span = 1;
   *   while (getValue(rowIndex + span) === value) span++;
   *   return span;
   * }
   */
  rowSpan?: RowSpanResolver;
}

/**
 * Parameters passed to a column's {@link ColumnDef.rowSpan} resolver.
 */
export interface RowSpanParams {
  /** Value of the anchor cell — this column at `rowIndex`. */
  value: unknown;
  /** Absolute row index of the anchor cell being measured. */
  rowIndex: number;
  /** Read this column's value at any absolute row, for looking ahead/behind. */
  getValue: (row: number) => unknown;
}

/**
 * Returns how many rows a cell spans in its column (1 = no span). See
 * {@link ColumnDef.rowSpan}.
 */
export type RowSpanResolver = (params: RowSpanParams) => number;

/**
 * Sort icons configuration
 */
export interface SortIcons {
  asc?: string; // Icon for ascending sort (default: '▲')
  desc?: string; // Icon for descending sort (default: '▼')
}
