/**
 * Parameters passed to column-level `cellClass` / `cellStyle` callbacks.
 */
export interface CellStyleParams {
  /** Row index in display order. */
  row: number;
  /** Column index in data order. */
  col: number;
  /** Column field name, or `''` when unspecified. */
  field: string;
  /** Raw cell value. */
  value: any;
  /** Full row record, if available. */
  data: any;
}

/**
 * Accepted return/config value for `ColumnDef.cellClass`.
 */
export type CellClassValue =
  | string
  | ReadonlyArray<string | null | undefined | false>
  | null
  | undefined
  | false;

/**
 * Accepted return/config value for `ColumnDef.cellStyle`.
 * Keys may be camelCase (`backgroundColor`), kebab-case (`background-color`),
 * or CSS custom properties (`--accent`).
 */
export type CellStyleValue =
  | Record<string, string | number | null | undefined>
  | null
  | undefined;

/**
 * Read access handed to a {@link CellStyleProvider} so it can inspect cell/row
 * values without reaching into grid internals.
 */
export interface CellStyleContext {
  /** Full row record for a row index, in display order. */
  getRowData: (row: number) => unknown;
  /** Cell value at `(row, col)`. */
  getValue: (row: number, col: number) => unknown;
  /** Column field name for a column index. */
  getField: (col: number) => string | undefined;
  /** Total row count, for bounds-aware callers. */
  rowCount: number;
  /** Total column count, for bounds-aware callers. */
  colCount: number;
}

/**
 * Per-cell styling returned by a {@link CellStyleProvider}.
 */
export interface CellStyleResult {
  /** CSS classes added to the cell element. */
  classes?: string[];
  /**
   * Inline styles keyed by CSS property name in kebab-case (e.g.
   * `'background-color'`). Applied via `style.setProperty`, so custom
   * properties (`--foo`) work too.
   */
  style?: Record<string, string>;
}

/**
 * Supplies grid-wide per-cell class/style to the renderer. Core ships no
 * implementation — grid-wide cell styling is off unless a provider is set on
 * `GridOptions.cellStyleProvider` (see `@zengrid/enterprise`'s `cellStyling()`).
 */
export interface CellStyleProvider {
  /**
   * Return the class/style for `(row, col)`, or `undefined` when unstyled.
   * Keep it pure and cheap — it is consulted during rendering.
   */
  getCellStyle(row: number, col: number, ctx: CellStyleContext): CellStyleResult | undefined;
  /**
   * Optional change notification. When styling depends on mutable state, call
   * the subscriber to force a re-render; return an unsubscribe function.
   */
  subscribe?(cb: () => void): () => void;
}

/**
 * Normalize a {@link CellClassValue} into a flat list of non-empty CSS class
 * tokens. Whitespace-delimited strings are split; falsy entries are ignored.
 */
export function toCellClasses(value: CellClassValue): string[] {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  const result: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    for (const token of item.split(/\s+/)) {
      if (token) result.push(token);
    }
  }
  return result;
}

function toKebabCase(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
}

/**
 * Normalize a {@link CellStyleValue} into a kebab-case string map suitable
 * for `element.style.setProperty`. Null/undefined values are omitted; custom
 * properties (`--x`) pass through unchanged.
 */
export function toCellStyle(value: CellStyleValue): Record<string, string> {
  if (!value) return {};
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (raw === null || raw === undefined) continue;
    result[toKebabCase(key)] = String(raw);
  }
  return result;
}
