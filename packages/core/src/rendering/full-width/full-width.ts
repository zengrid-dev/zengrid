import type { CellRenderer } from '../renderers';

/**
 * Read access the grid hands a {@link FullWidthRowProvider} so it can inspect a
 * row's data without reaching into grid internals.
 */
export interface FullWidthRowContext {
  /** The full row record for a row index, in display order. */
  getRowData: (row: number) => unknown;
  /** Total row count, for bounds-aware callers. */
  rowCount: number;
}

/**
 * What a provider contributes for a full-width row. When present for a row, the
 * grid draws **one** cell spanning the full content width (all columns) instead
 * of the per-column cells, and paints it with the given renderer/classes/style.
 */
export interface FullWidthRowResult {
  /**
   * Renderer for the single full-width cell — a registry name or a
   * {@link CellRenderer} instance. Omit to fall back to the default text
   * renderer over {@link value}.
   */
  renderer?: CellRenderer | string;
  /**
   * Value handed to the renderer. Defaults to the row's data object, so a
   * custom renderer can read the whole record.
   */
  value?: unknown;
  /** Extra CSS classes added to the full-width cell. */
  classes?: string[];
  /**
   * Inline styles set on the full-width cell, keyed by CSS property name in
   * kebab-case (e.g. `'background-color'`). Applied via `style.setProperty`, so
   * custom properties (`--foo`) work too.
   */
  style?: Record<string, string>;
}

/**
 * Supplies full-width rows to the renderer. Core ships no implementation — the
 * grid draws a full-width row only when a provider is set on
 * `GridOptions.fullWidthProvider` (see `@zengrid/enterprise`'s `fullWidthRows()`),
 * so the default build is unaffected. Consulted for each visible row per render
 * pass.
 */
export interface FullWidthRowProvider {
  /**
   * Return the full-width contribution for a row, or `undefined`/nothing when the
   * row renders normally (as per-column cells). Keep it pure and cheap — it is
   * consulted during rendering.
   */
  getFullWidthRow(row: number, ctx: FullWidthRowContext): FullWidthRowResult | undefined;
  /**
   * Optional change notification. When which rows are full-width depends on
   * mutable state, call the subscriber to force a re-render; return an
   * unsubscribe function.
   */
  subscribe?(cb: () => void): () => void;
}
