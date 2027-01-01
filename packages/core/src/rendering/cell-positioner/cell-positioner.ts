import type {
  CellPositioner as ICellPositioner,
  CellPositionerOptions,
} from './cell-positioner.interface';
import type { CellRef, VisibleRange } from '../../types';
import type { CellRenderer, RenderParams } from '../renderers';
import { RendererCache } from '../cache';
import type { ViewportModel } from '../../features/viewport/viewport-model';
import type { ViewportEvent } from '../../features/viewport/types';
import type { StateSubscriber } from '@zengrid/shared';
import type { ColumnDef } from '../../types/column';
import type { ColumnSpanInfo } from '../row-span/row-span';
import type { RowStyleResult } from '../row-style/row-style';
import type { FullWidthRowResult } from '../full-width/full-width';
import type { CellStyleParams } from '../cell-style/cell-style';
import { toCellClasses, toCellStyle } from '../cell-style/cell-style';
import type { ResolvedColumnPin } from '../col-pin/col-pin';
import { resolveColumnPin } from '../col-pin/col-pin';
import { IS_DEV } from '../../reactive/debug';

/**
 * CSS classes for cell overflow modes
 * Used by applyOverflowClass helper to avoid duplication
 */
const OVERFLOW_CLASSES = [
  'zg-cell-overflow-clip',
  'zg-cell-overflow-ellipsis',
  'zg-cell-overflow-wrap',
  'zg-cell-overflow-scroll',
  'zg-cell-overflow-expand',
] as const;

/**
 * CSS classes for cell horizontal alignment
 * Used by applyAlignClass helper to avoid duplication
 */
const ALIGN_CLASSES = ['zg-cell-align-left', 'zg-cell-align-center', 'zg-cell-align-right'] as const;

/**
 * CellPositioner - Orchestrates cell rendering
 *
 * Coordinates VirtualScroller, CellPool, and RendererRegistry
 * to efficiently render only visible cells.
 *
 * @example
 * ```typescript
 * const positioner = new CellPositioner({
 *   scroller: virtualScroller,
 *   pool: cellPool,
 *   registry: rendererRegistry,
 *   getData: (row, col) => data[row][col],
 *   getColumn: (col) => columns[col],
 * });
 *
 * // Render on scroll
 * viewport.addEventListener('scroll', (e) => {
 *   positioner.renderVisibleCells(e.target.scrollTop, e.target.scrollLeft);
 * });
 * ```
 */
export class CellPositioner implements ICellPositioner {
  private scroller: CellPositionerOptions['scroller'];
  private pool: CellPositionerOptions['pool'];
  private registry: CellPositionerOptions['registry'];
  private cache: CellPositionerOptions['cache'];
  private getData: CellPositionerOptions['getData'];
  private getRowData: CellPositionerOptions['getRowData'];
  private getColumn: CellPositionerOptions['getColumn'];
  private isSelected: NonNullable<CellPositionerOptions['isSelected']>;
  private isActive: NonNullable<CellPositionerOptions['isActive']>;
  private isEditing: NonNullable<CellPositionerOptions['isEditing']>;
  private rowHeightManager: CellPositionerOptions['rowHeightManager'];
  private spanProvider: CellPositionerOptions['spanProvider'];
  private rowStyleProvider: CellPositionerOptions['rowStyleProvider'];
  private cellStyleProvider: CellPositionerOptions['cellStyleProvider'];
  private colPinProvider: CellPositionerOptions['colPinProvider'];
  private fullWidthProvider: CellPositionerOptions['fullWidthProvider'];
  private getPinColumns: CellPositionerOptions['getPinColumns'];
  // The scrolling cells container and the frozen-column sticky bands. Pinned
  // cells are re-parented from the cells container into a band (and back when
  // unpinned); the band's CSS `position: sticky` freezes them horizontally.
  private cellsContainer: HTMLElement | null;
  private pinLeftBand: HTMLElement | null;
  private pinRightBand: HTMLElement | null;
  // Resolved frozen-column layout for the current pass (null when no provider or
  // no columns are pinned). Recomputed each pass since widths/order can change.
  private colPin: ResolvedColumnPin | null = null;

  private lastRange: VisibleRange | null = null;
  // Offset (scrollTop - virtualTop) translating virtual Y coordinates into
  // compressed DOM scroll coordinates. Always 0 when total height <= maxScrollHeight.
  private scrollYOffset = 0;
  // Row-style results memoized for the current render pass, keyed by row. Cleared
  // each pass since the provider may depend on mutable state; `null` marks a row
  // the provider styled with nothing (so it isn't re-queried within the pass).
  private rowStyleCache: Map<number, RowStyleResult | null> = new Map();
  // The row-style classes/props last applied to each pooled element, so a recycled
  // cell can be stripped of a prior row's styling before the new row's is applied.
  private appliedRowStyle: WeakMap<HTMLElement, { classes: string[]; props: string[] }> =
    new WeakMap();
  // The per-cell classes/props last applied to each pooled element (from the
  // column-level `cellClass`/`cellStyle` and the grid-wide provider), so a
  // recycled cell is stripped of a prior cell's styling before the new one's.
  private appliedCellStyle: WeakMap<HTMLElement, { classes: string[]; props: string[] }> =
    new WeakMap();
  // Row-span layout for the current render pass, keyed by column index. Only
  // columns whose ColumnDef supplies a `rowSpan` resolver appear here, and only
  // when they produce at least one anchor in the visible window. Recomputed each
  // pass because spans are window-local (their heights depend on the top row).
  private spanInfo: Map<number, ColumnSpanInfo> = new Map();
  // Full-width rows for the current render pass, keyed by row index. A row here
  // is drawn as one cell spanning the whole content width; its per-column cells
  // are skipped. Recomputed each pass (which rows qualify may depend on state).
  private fullWidthRows: Map<number, FullWidthRowResult> = new Map();
  private renderedCells: Map<string, string> = new Map(); // key -> renderer name
  private activeElements: Map<string, HTMLElement> = new Map(); // key -> pooled element
  // The renderer instance actually applied to each pooled element. Keyed by the
  // element (not the cell key) so destroy() dispatches to the correct renderer
  // even for instance renderers, whose constructor.name is not in the registry.
  private appliedRenderer: WeakMap<HTMLElement, CellRenderer> = new WeakMap();

  // Height measurement state (single RAF batch)
  private rafPending = false;
  private rowsToMeasure: Map<number, HTMLElement[]> = new Map(); // row -> auto-height cells
  private heightCache: Map<number, number> = new Map(); // row -> measured height

  // Reactive subscription
  private viewportSubscription: (() => void) | null = null;

  // Device-pixel-ratio (browser zoom) change tracking - re-snap edges on zoom
  private dprQuery: MediaQueryList | null = null;
  private dprListener: (() => void) | null = null;

  constructor(options: CellPositionerOptions) {
    this.scroller = options.scroller;
    this.pool = options.pool;
    this.registry = options.registry;
    this.cache = options.cache;
    this.getData = options.getData;
    this.getRowData = options.getRowData;
    this.getColumn = options.getColumn;
    this.isSelected = options.isSelected ?? (() => false);
    this.isActive = options.isActive ?? (() => false);
    this.isEditing = options.isEditing ?? (() => false);
    this.rowHeightManager = options.rowHeightManager;
    this.spanProvider = options.spanProvider;
    this.rowStyleProvider = options.rowStyleProvider;
    this.cellStyleProvider = options.cellStyleProvider;
    this.colPinProvider = options.colPinProvider;
    this.fullWidthProvider = options.fullWidthProvider;
    this.getPinColumns = options.getPinColumns;
    this.cellsContainer = options.cellsContainer ?? null;
    this.pinLeftBand = options.pinLeftBand ?? null;
    this.pinRightBand = options.pinRightBand ?? null;
    this.setupDprListener();
  }

  /**
   * Re-render on device-pixel-ratio change (browser zoom) so cell edges re-snap to
   * whole device pixels. A `resolution` media query fires only when the DPR actually
   * changes - not on ordinary resize - and is bound to the current DPR, so it is
   * re-armed after every change.
   */
  private setupDprListener(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const arm = (): void => {
      if (this.dprQuery && this.dprListener) {
        this.dprQuery.removeEventListener('change', this.dprListener);
      }
      const dpr = window.devicePixelRatio || 1;
      this.dprQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
      this.dprListener = () => {
        arm();
        this.refresh();
      };
      this.dprQuery.addEventListener('change', this.dprListener);
    };
    arm();
  }

  /**
   * Subscribe to viewport changes (reactive mode)
   */
  subscribeToViewport(viewportModel: ViewportModel): () => void {
    const subscriber: StateSubscriber<ViewportEvent> = {
      onChange: (event: ViewportEvent) => {
        this.handleViewportChange(event);
      },
    };

    this.viewportSubscription = viewportModel.subscribe(subscriber);
    return this.viewportSubscription;
  }

  private computeScrollYOffset(scrollTop: number): number {
    const safeScrollTop = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
    const virtualTop =
      typeof this.scroller.scrollOffsetToVirtualOffset === 'function'
        ? this.scroller.scrollOffsetToVirtualOffset(safeScrollTop)
        : safeScrollTop;
    return safeScrollTop - virtualTop;
  }

  /**
   * Handle viewport change reactively
   */
  private handleViewportChange(event: ViewportEvent): void {
    const range = event.newRange;
    this.renderCellsInRange(range);
  }

  renderVisibleCells(scrollTop: number, scrollLeft: number): void {
    const nextYOffset = this.computeScrollYOffset(scrollTop);
    const yOffsetChanged = nextYOffset !== this.scrollYOffset;
    this.scrollYOffset = nextYOffset;
    const range = this.scroller.calculateVisibleRange(scrollTop, scrollLeft);
    this.renderCellsInRange(range, yOffsetChanged);
  }

  /**
   * Recompute the frozen-column layout for this pass. No-op (clears) unless a
   * `colPinProvider` is set and it reports at least one pinned column.
   */
  private computeColPin(): void {
    if (!this.colPinProvider || !this.getPinColumns) {
      this.colPin = null;
      return;
    }
    const columns = this.getPinColumns();
    if (!columns || columns.length === 0) {
      this.colPin = null;
      return;
    }
    const layout = this.colPinProvider.getPinned({ columns });
    const resolved = resolveColumnPin(layout, (col) => columns[col]?.width ?? 0);
    this.colPin = resolved.hasPins ? resolved : null;
  }

  /**
   * Render the pinned columns for a row range into their sticky bands. The bands
   * are CSS `position: sticky`, so the compositor freezes the columns
   * horizontally with no per-frame JS — a pinned cell already drawn needs no
   * scroll-driven update at all (unlike the old approach that re-set `left` each
   * scroll frame and fought the compositor, causing the wobble). Called after the
   * normal loop and before the pool releases unused cells, so their keys survive.
   */
  private renderPinnedColumns(
    startRow: number,
    endRow: number,
    activeKeys: Set<string>,
    forceRender: boolean
  ): void {
    const pin = this.colPin;
    if (!pin) return;
    const colCount = this.scroller.colCount;
    for (const col of [...pin.leftCols, ...pin.rightCols]) {
      if (col < 0 || col >= colCount) continue;
      const side = pin.sideOf(col);
      if (!side) continue;
      for (let row = startRow; row < endRow; row++) {
        if (this.fullWidthRows.size > 0 && this.fullWidthRows.has(row)) continue;
        if (this.spanInfo.size > 0 && this.isCovered(row, col)) continue;
        const key = this.getCellKey(row, col);
        activeKeys.add(key);
        // Render only when forced (data refresh), for span columns (their
        // heights/roles are window-relative), or for a row that just scrolled
        // into view. Horizontal freezing is handled by the band's CSS.
        if (forceRender || this.spanInfo.has(col) || !this.renderedCells.has(key)) {
          this.renderCell(row, col, key, side);
        }
      }
    }
  }

  /**
   * Render cells in a specific range with two-phase auto-height measurement
   *
   * Phase 1: Render all cells with current/cached heights
   * Phase 2 (RAF): Measure auto-height cells, update heights, re-position if needed
   */
  private renderCellsInRange(range: VisibleRange, forceReposition = false): void {
    this.computeSpans(range);
    this.computeColPin();
    this.computeFullWidth(range);
    this.rowStyleCache.clear();
    const activeKeys = new Set<string>();

    // PHASE 1: Render all visible cells
    for (let row = range.startRow; row < range.endRow; row++) {
      // Full-width rows are drawn as one spanning cell (below), not per-column.
      if (this.fullWidthRows.size > 0 && this.fullWidthRows.has(row)) continue;
      for (let col = range.startCol; col < range.endCol; col++) {
        // Covered rows sit under an anchor above them: skip so the pool releases
        // them and no cell is drawn over the tall anchor.
        if (this.spanInfo.size > 0 && this.isCovered(row, col)) continue;
        // Pinned columns are drawn separately (sticky) so they always render and
        // ride the scroll — skip them in the normal body loop.
        if (this.colPin && this.colPin.sideOf(col)) continue;

        const key = this.getCellKey(row, col);
        activeKeys.add(key);

        // Span columns re-render every pass: an anchor's height sums the covered
        // rows, which is window-relative, and a cell's anchor/normal role flips as
        // the top row scrolls. Other columns keep the newly-visible fast path.
        if (this.spanInfo.has(col) || forceReposition) {
          this.renderCell(row, col, key);
        } else if (!this.renderedCells.has(key)) {
          this.renderCell(row, col, key);
        }
      }
    }

    // Pinned columns: repositioned sticky each pass, re-rendered only for
    // newly-visible rows (see renderPinnedColumns).
    this.renderPinnedColumns(range.startRow, range.endRow, activeKeys, forceReposition);

    // Full-width rows: one spanning cell each, re-rendered only for newly-visible
    // rows (their width follows a resize via refresh's forceRender).
    this.renderFullWidthRows(range.startRow, range.endRow, activeKeys, forceReposition);

    // Destroy renderers for cells no longer visible before releasing elements
    for (const key of Array.from(this.activeElements.keys())) {
      if (!activeKeys.has(key)) {
        this.destroyCell(key);
      }
    }

    // Release cells no longer visible
    this.pool.releaseExcept(activeKeys);

    // Clean up rendered cells tracking
    for (const key of this.renderedCells.keys()) {
      if (!activeKeys.has(key)) {
        this.renderedCells.delete(key);
      }
    }

    this.lastRange = range;

    // PHASE 2: Schedule measurement for auto-height rows (if any pending)
    if (this.rowsToMeasure.size > 0) {
      this.scheduleMeasurement();
    }
  }

  updateCells(cells: CellRef[]): void {
    for (const cell of cells) {
      const key = this.getCellKey(cell.row, cell.col);
      if (this.renderedCells.has(key)) {
        this.renderCell(cell.row, cell.col, key);
      }
    }
  }

  refresh(): void {
    if (!this.lastRange) {
      if (IS_DEV) {
        console.warn('[CellPositioner] refresh() no-op: lastRange is null. Was the positioner recreated without rendering?');
      }
      return;
    }

    // The row/col count can shrink after lastRange was recorded (e.g. a backend
    // response with fewer rows). Clamp to current bounds so a stale out-of-range
    // index is never positioned (the height/width provider would throw), and
    // release the cells that fell outside so no ghost rows linger.
    const endRow = Math.min(this.lastRange.endRow, this.scroller.rowCount);
    const endCol = Math.min(this.lastRange.endCol, this.scroller.colCount);
    const startRow = Math.min(this.lastRange.startRow, endRow);
    const startCol = Math.min(this.lastRange.startCol, endCol);

    const clamped = { startRow, endRow, startCol, endCol };
    this.computeSpans(clamped);
    this.computeColPin();
    this.computeFullWidth(clamped);
    this.rowStyleCache.clear();

    const activeKeys = new Set<string>();
    for (let row = startRow; row < endRow; row++) {
      if (this.fullWidthRows.size > 0 && this.fullWidthRows.has(row)) continue;
      for (let col = startCol; col < endCol; col++) {
        if (this.spanInfo.size > 0 && this.isCovered(row, col)) continue;
        if (this.colPin && this.colPin.sideOf(col)) continue;
        const key = this.getCellKey(row, col);
        activeKeys.add(key);
        this.renderCell(row, col, key);
      }
    }

    this.renderPinnedColumns(startRow, endRow, activeKeys, true);
    this.renderFullWidthRows(startRow, endRow, activeKeys, true);

    // Destroy renderers for cells dropped from the clamped range before releasing
    for (const key of Array.from(this.activeElements.keys())) {
      if (!activeKeys.has(key)) {
        this.destroyCell(key);
      }
    }

    this.pool.releaseExcept(activeKeys);
    for (const key of this.renderedCells.keys()) {
      if (!activeKeys.has(key)) {
        this.renderedCells.delete(key);
      }
    }

    this.lastRange = clamped;
  }

  /**
   * Clear rendered cells tracking so next renderVisibleCells re-renders all cells
   */
  clearRenderedCells(): void {
    this.renderedCells.clear();
  }

  refreshSelectionClasses(): void {
    if (!this.lastRange) {
      if (IS_DEV) {
        console.warn('[CellPositioner] refreshSelectionClasses() no-op: lastRange is null. Was the positioner recreated without rendering?');
      }
      return;
    }

    for (let row = this.lastRange.startRow; row < this.lastRange.endRow; row++) {
      for (let col = this.lastRange.startCol; col < this.lastRange.endCol; col++) {
        const key = this.getCellKey(row, col);
        if (!this.renderedCells.has(key)) continue;
        const element = this.pool.acquire(key);
        element.classList.toggle('zg-cell-selected', this.isSelected(row, col));
        element.classList.toggle('zg-cell-active', this.isActive(row, col));
        element.classList.toggle('zg-cell-editing', this.isEditing(row, col));
      }
    }
  }

  destroy(): void {
    // Unsubscribe from viewport changes
    if (this.viewportSubscription) {
      this.viewportSubscription();
      this.viewportSubscription = null;
    }

    // Remove device-pixel-ratio (zoom) listener
    if (this.dprQuery && this.dprListener) {
      this.dprQuery.removeEventListener('change', this.dprListener);
      this.dprQuery = null;
      this.dprListener = null;
    }

    // Destroy all active cell renderers before clearing the pool
    for (const key of Array.from(this.activeElements.keys())) {
      this.destroyCell(key);
    }

    this.pool.clear();
    this.renderedCells.clear();
    this.lastRange = null;
  }

  private destroyCell(key: string): void {
    const element = this.activeElements.get(key);
    if (!element) return;
    const prevRenderer = this.appliedRenderer.get(element);
    if (prevRenderer) {
      prevRenderer.destroy(element);
      this.appliedRenderer.delete(element);
    }
    this.activeElements.delete(key);
  }

  private renderCell(
    row: number,
    col: number,
    key: string,
    pinSide?: 'left' | 'right'
  ): void {
    const element = this.pool.acquire(key);
    if (!element.classList.contains('zg-cell')) {
      element.classList.add('zg-cell');
    }
    const position = this.scroller.getCellPosition(row, col);
    const value = this.getData(row, col);
    const column = this.getColumn?.(col);
    const rowData = this.getRowData?.(row);

    // Snap each cell EDGE (not its width) to a whole device pixel. The 1px inset
    // box-shadow that draws a cell border collapses to nothing when the edge lands on
    // a fractional device row - which is what happens at 100% zoom on fractional-DPR
    // displays (Windows 125%/150% scaling), causing borders to vanish "randomly".
    // Because offsets are prefix sums (offset(c) + width(c) === offset(c+1)), snapping
    // the left/right edges independently keeps neighbours exactly flush: no gaps or
    // overlaps, and it stays correct through column resizing and row-height changes.
    // Row-span anchors are drawn as one tall cell whose height sums the covered
    // rows below; the covered cells themselves are skipped in the render loop.
    const span = this.spanAt(row, col);
    let spannedHeight = position.height;
    if (span > 1) {
      spannedHeight = 0;
      const end = row + span;
      for (let r = row; r < end; r++) spannedHeight += this.scroller.getRowHeight(r);
    }

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const y = position.y + this.scrollYOffset;
    const left = Math.round(position.x * dpr) / dpr;
    const top = Math.round(y * dpr) / dpr;
    const width = Math.round((position.x + position.width) * dpr) / dpr - left;
    const height = Math.round((y + spannedHeight) * dpr) / dpr - top;

    // Position the cell using batched style updates (cssText) to prevent layout thrashing
    // This is critical for scroll performance - individual style.property assignments
    // can trigger multiple style recalculations, while cssText batches them
    element.style.cssText = `position: absolute; left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px;`;

    // For auto-height columns being measured, allow the cell to expand beyond the set height
    // This is only for the MEASUREMENT phase - after measurement, all cells use the measured height
    const needsMeasurement = this.rowHeightManager?.needsMeasurement(row);
    if (needsMeasurement && column?.autoHeight) {
      // Override height constraint for measurement - let content expand
      // The browser will naturally reflow, and we'll measure in the next frame via RAF
      element.style.height = 'auto';
      element.style.minHeight = `${height}px`;
    }
    element.setAttribute('data-row', row.toString());
    element.setAttribute('data-col', col.toString());
    element.classList.toggle('zg-cell-last-col', col === this.scroller.colCount - 1);
    element.classList.toggle('zg-cell-row-span', span > 1);

    // Frozen column: place the cell at its band-local offset inside the sticky
    // pin band and re-parent it there. The band's CSS `position: sticky` freezes
    // it horizontally on the compositor (no scroll listener, no wobble) and its
    // z-index paints it above the scrolling body. A recycled cell that is no
    // longer pinned drops the marker and moves back to the scrolling container.
    if (pinSide && this.colPin) {
      const bandLeft = this.colPin.bandLeft(col);
      element.style.left = `${Math.round(bandLeft * dpr) / dpr}px`;
      const band = pinSide === 'left' ? this.pinLeftBand : this.pinRightBand;
      if (band && element.parentNode !== band) band.appendChild(element);
      element.classList.add('zg-cell-pinned-col');
      element.classList.toggle('zg-cell-pinned-col-left', pinSide === 'left');
      element.classList.toggle('zg-cell-pinned-col-right', pinSide === 'right');
    } else {
      if (element.classList.contains('zg-cell-pinned-col')) {
        element.classList.remove(
          'zg-cell-pinned-col',
          'zg-cell-pinned-col-left',
          'zg-cell-pinned-col-right'
        );
      }
      if (this.cellsContainer && element.parentNode !== this.cellsContainer) {
        this.cellsContainer.appendChild(element);
      }
    }

    // Get renderer - handle both string names and renderer instances
    let renderer: any;
    let rendererName: string;

    if (column?.renderer) {
      // Check if it's a renderer instance (has render method)
      if (typeof column.renderer === 'object' && 'render' in column.renderer) {
        renderer = column.renderer;
        rendererName = renderer.constructor.name || 'custom';
      } else {
        // It's a string name - look it up in registry
        rendererName = column.renderer as string;
        renderer = this.registry.get(rendererName);
      }
    } else {
      // Default to text renderer
      rendererName = 'text';
      renderer = this.registry.get(rendererName);
    }

    // Prepare render params
    const params: RenderParams = {
      cell: { row, col },
      position,
      value,
      column,
      rowData,
      isSelected: this.isSelected(row, col),
      isActive: this.isActive(row, col),
      isEditing: this.isEditing(row, col),
    };

    // Generate cache key (skip HTML-string caching for interactive renderers,
    // which lose event listeners / body-portaled DOM when restored via innerHTML)
    const cacheKey = this.cache && renderer.cacheable !== false
      ? RendererCache.generateKey(row, col, value, rendererName, {
          isSelected: params.isSelected,
          isActive: params.isActive,
          isEditing: params.isEditing,
        })
      : null;

    // Check cache before rendering
    if (cacheKey && this.cache) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        // Renderer changed for this recycled element: destroy the previous one so
        // its classes (alignment via zg-cell-text/zg-cell-number, or padding-0
        // containers like zg-cell-checkbox-container) are stripped before we apply
        // the cached content's classes additively.
        const prevRenderer = this.appliedRenderer.get(element);
        if (prevRenderer && prevRenderer !== renderer) {
          prevRenderer.destroy(element);
        }

        // Use cached content
        element.innerHTML = cached.html;

        // Apply cached classes
        if (cached.classes) {
          cached.classes.forEach((cls) => element.classList.add(cls));
        }

        // Re-apply inline styles the renderer set on the cell (the cssText
        // reset above wiped them, and innerHTML does not carry them).
        if (cached.styles) {
          cached.styles.forEach(([prop, val]) => element.style.setProperty(prop, val));
        }

        this.renderedCells.set(key, rendererName);
        this.appliedRenderer.set(element, renderer);
        this.activeElements.set(key, element);

        // Apply state classes
        element.classList.toggle('zg-cell-selected', params.isSelected);
        element.classList.toggle('zg-cell-active', params.isActive);
        element.classList.toggle('zg-cell-editing', params.isEditing);

        // Apply overflow mode class (from column config) - even for cached content
        this.applyOverflowClass(element, column);
        this.applyAlignClass(element, column);
        this.applyRowStyle(element, row);
        this.applyCellStyle(element, row, col, value, column, rowData);

        // CRITICAL: Measure row height even for cached content
        // Cached content still needs height measurement for auto-height columns
        this.measureRowIfNeeded(row, col, element);

        return;
      }
    }

    // Render or update (cache miss or no cache). The render/update decision is
    // keyed per cell: the pool wipes an element's innerHTML on release, so a
    // recycled element must be re-rendered even when the renderer is unchanged.
    const lastRendererName = this.renderedCells.get(key);

    // Capture classes/styles before render for delta calculation.
    // Style snapshot is only needed when the result will be cached.
    const classesBefore = new Set(Array.from(element.classList));
    const stylesBefore = cacheKey ? this.snapshotStyles(element) : null;

    const didRender = lastRendererName !== rendererName || !lastRendererName;

    if (didRender) {
      // Renderer changed or first render for this key - destroy the renderer
      // previously applied to this element before rendering again.
      const prevRenderer = this.appliedRenderer.get(element);
      if (prevRenderer) {
        prevRenderer.destroy(element);
      }
      renderer.render(element, params);
    } else {
      // Same renderer - just update
      renderer.update(element, params);
    }
    this.renderedCells.set(key, rendererName);
    this.appliedRenderer.set(element, renderer);
    this.activeElements.set(key, element);

    // Apply optional renderer class (before caching so it's included)
    if (renderer.getCellClass) {
      const rendererClass = renderer.getCellClass(params);
      if (rendererClass) {
        element.classList.add(rendererClass);
      }
    }

    // Cache the rendered content with all classes added by renderer.
    // Only cache from the render branch: there classesBefore/stylesBefore are a
    // clean baseline (pool reset + structural classes), so the delta captures
    // every renderer-owned class/style. In the update branch the element still
    // holds the renderer's classes from its prior render, so the delta would
    // omit them (e.g. zg-cell-number) and a later cache-hit on a freshly-pooled
    // element would drop that styling.
    if (cacheKey && this.cache && didRender) {
      // Calculate delta: classes added during render
      const addedClasses: string[] = [];
      element.classList.forEach((cls) => {
        if (!classesBefore.has(cls)) {
          addedClasses.push(cls);
        }
      });

      const addedStyles = stylesBefore ? this.styleDelta(stylesBefore, element) : undefined;

      this.cache.set(cacheKey, {
        html: element.innerHTML,
        classes: addedClasses.length > 0 ? addedClasses : undefined,
        styles: addedStyles,
      });
    }

    // Apply state classes
    element.classList.toggle('zg-cell-selected', params.isSelected);
    element.classList.toggle('zg-cell-active', params.isActive);
    element.classList.toggle('zg-cell-editing', params.isEditing);

    // Apply overflow mode class (from column config)
    this.applyOverflowClass(element, column);
    this.applyAlignClass(element, column);
    this.applyRowStyle(element, row);
    this.applyCellStyle(element, row, col, value, column, rowData);

    // Measure row height if needed (after rendering is complete)
    this.measureRowIfNeeded(row, col, element);
  }

  /**
   * Track auto-height cells for measurement in next RAF
   */
  private measureRowIfNeeded(row: number, col: number, element: HTMLElement): void {
    if (!this.rowHeightManager) {
      return;
    }

    // Check if this row needs measurement
    const needsMeasurement = this.rowHeightManager.needsMeasurement(row);
    if (!needsMeasurement) {
      return;
    }

    // Get the column definition to check if it affects height
    const column = this.getColumn?.(col);
    if (!column?.autoHeight) {
      // This column doesn't affect row height, skip
      return;
    }

    // Track this cell for measurement
    if (!this.rowsToMeasure.has(row)) {
      this.rowsToMeasure.set(row, []);
    }
    this.rowsToMeasure.get(row)!.push(element);
  }

  /**
   * Schedule measurement in next RAF (single batched callback)
   */
  private scheduleMeasurement(): void {
    if (this.rafPending || this.rowsToMeasure.size === 0) {
      return;
    }

    this.rafPending = true;

    requestAnimationFrame(() => {
      this.rafPending = false;
      this.processMeasurements();
    });
  }

  /**
   * PHASE 2: Measure all tracked cells, update heights, re-position affected rows
   * Called once per frame via RAF
   */
  private processMeasurements(): void {
    if (this.rowsToMeasure.size === 0) {
      return;
    }

    const heightUpdates = new Map<number, number>();
    // Get default height from row height manager stats
    const stats = this.rowHeightManager?.getStats();
    const defaultHeight = stats?.defaultHeight ?? 30;

    // STEP 1: Measure all rows (batched reads - browser has already reflowed)
    for (const [row, cells] of this.rowsToMeasure) {
      // Find max height among all auto-height cells in this row
      let maxHeight = defaultHeight;
      for (const cell of cells) {
        // Let content expand naturally
        const originalHeight = cell.style.height;
        cell.style.height = 'auto';
        const rect = cell.getBoundingClientRect();
        maxHeight = Math.max(maxHeight, rect.height);
        cell.style.height = originalHeight; // Restore
      }

      const measuredHeight = Math.ceil(maxHeight);
      const currentHeight = this.scroller.getRowHeight(row);

      // Only update if height changed
      if (measuredHeight !== currentHeight) {
        heightUpdates.set(row, measuredHeight);
      }

      // Cache the measurement
      this.heightCache.set(row, measuredHeight);
    }

    // Clear pending measurements
    this.rowsToMeasure.clear();

    if (heightUpdates.size === 0) {
      return;
    }

    // STEP 2: Batch update HeightProvider
    const heightProvider = this.scroller.getHeightProvider();
    if (heightProvider && heightProvider.batchSetHeight) {
      heightProvider.batchSetHeight(heightUpdates);
    } else if (heightProvider && heightProvider.setHeight) {
      // Fallback to individual updates if batchSetHeight not available
      for (const [row, height] of heightUpdates) {
        heightProvider.setHeight(row, height);
      }
    }

    // STEP 3: Force re-render of visible cells to apply new heights
    // Since heights changed, Y positions of affected rows need updating
    // Clear the renderedCells cache for affected rows to force re-render
    if (this.lastRange) {
      const minChangedRow = Math.min(...heightUpdates.keys());
      for (let row = minChangedRow; row < this.lastRange.endRow; row++) {
        for (let col = this.lastRange.startCol; col < this.lastRange.endCol; col++) {
          const key = this.getCellKey(row, col);
          this.renderedCells.delete(key);
        }
      }
      // Trigger re-render with current range
      this.renderCellsInRange(this.lastRange);
    }
  }

  /**
   * Apply overflow mode CSS class to a cell element
   * Extracts common logic for applying overflow styles based on column config
   * @param element - Cell DOM element
   * @param column - Column definition (may be undefined)
   */
  private applyOverflowClass(element: HTMLElement, column: ColumnDef | undefined): void {
    // Remove any existing overflow classes
    element.classList.remove(...OVERFLOW_CLASSES);
    if (!column?.overflow?.mode) {
      return;
    }
    // Add the configured overflow class
    element.classList.add(`zg-cell-overflow-${column.overflow.mode}`);
  }

  /**
   * Apply the horizontal alignment class from the column definition. Explicit
   * `align` wins over renderer defaults (e.g. the number renderer's right
   * alignment) because the `.zg-cell.zg-cell-align-*` selectors are more
   * specific than the single-class renderer selectors.
   */
  private applyAlignClass(element: HTMLElement, column: ColumnDef | undefined): void {
    element.classList.remove(...ALIGN_CLASSES);
    if (!column?.align) {
      return;
    }
    element.classList.add(`zg-cell-align-${column.align}`);
  }

  /**
   * Apply the row-level classes/inline-styles for a cell's row. There is no
   * per-row DOM node, so a row's styling is stamped onto each of its cells here,
   * right after the column-level classes. Results are memoized per render pass,
   * and the classes/props applied to a pooled element are tracked so a recycled
   * cell is stripped of the previous row's styling before the new row's is set.
   */
  private applyRowStyle(element: HTMLElement, row: number): void {
    // Strip styling this pooled element carried from a prior row.
    const prev = this.appliedRowStyle.get(element);
    if (prev) {
      if (prev.classes.length > 0) element.classList.remove(...prev.classes);
      for (const prop of prev.props) element.style.removeProperty(prop);
      this.appliedRowStyle.delete(element);
    }

    if (!this.rowStyleProvider) {
      return;
    }

    let result = this.rowStyleCache.get(row);
    if (result === undefined) {
      result =
        this.rowStyleProvider.getRowStyle(row, {
          getRowData: (r) => this.getRowData?.(r),
          rowCount: this.scroller.rowCount,
        }) ?? null;
      this.rowStyleCache.set(row, result);
    }
    if (!result) {
      return;
    }

    const classes = result.classes ?? [];
    if (classes.length > 0) element.classList.add(...classes);

    const props: string[] = [];
    if (result.style) {
      for (const [prop, val] of Object.entries(result.style)) {
        element.style.setProperty(prop, val);
        props.push(prop);
      }
    }

    if (classes.length > 0 || props.length > 0) {
      this.appliedRowStyle.set(element, { classes: [...classes], props });
    }
  }

  /**
   * Apply per-cell classes/inline-styles onto a single cell — from the column's
   * declarative `cellClass`/`cellStyle` (a community primitive) and the grid-wide
   * `cellStyleProvider` (enterprise conditional formatting) combined. Applied
   * after the row-level styling so cell styling wins on conflicting keys. The
   * classes/props stamped on a pooled element are tracked so a recycled cell is
   * stripped of the previous cell's styling before the new one's is set.
   */
  private applyCellStyle(
    element: HTMLElement,
    row: number,
    col: number,
    value: unknown,
    column: ColumnDef | undefined,
    rowData: unknown
  ): void {
    // Strip styling this pooled element carried from a prior cell.
    const prev = this.appliedCellStyle.get(element);
    if (prev) {
      if (prev.classes.length > 0) element.classList.remove(...prev.classes);
      for (const prop of prev.props) element.style.removeProperty(prop);
      this.appliedCellStyle.delete(element);
    }

    if (!column?.cellClass && !column?.cellStyle && !this.cellStyleProvider) {
      return;
    }

    const classes = new Set<string>();
    const style: Record<string, string> = {};

    // Column-level declarative primitive (community).
    if (column?.cellClass || column?.cellStyle) {
      const params: CellStyleParams = {
        row,
        col,
        field: column.field ?? '',
        value,
        data: rowData,
      };
      if (column.cellClass) {
        const raw =
          typeof column.cellClass === 'function' ? column.cellClass(params) : column.cellClass;
        for (const cls of toCellClasses(raw)) classes.add(cls);
      }
      if (column.cellStyle) {
        const raw =
          typeof column.cellStyle === 'function' ? column.cellStyle(params) : column.cellStyle;
        Object.assign(style, toCellStyle(raw));
      }
    }

    // Grid-wide provider (enterprise). Applied last so it wins on conflicts.
    if (this.cellStyleProvider) {
      const result = this.cellStyleProvider.getCellStyle(row, col, {
        getRowData: (r) => this.getRowData?.(r),
        getValue: (r, c) => this.getData(r, c),
        getField: (c) => this.getColumn?.(c)?.field,
        rowCount: this.scroller.rowCount,
        colCount: this.scroller.colCount,
      });
      if (result) {
        for (const cls of result.classes ?? []) classes.add(cls);
        if (result.style) Object.assign(style, result.style);
      }
    }

    const classList = [...classes];
    if (classList.length > 0) element.classList.add(...classList);

    const props: string[] = [];
    for (const [prop, val] of Object.entries(style)) {
      element.style.setProperty(prop, val);
      props.push(prop);
    }

    if (classList.length > 0 || props.length > 0) {
      this.appliedCellStyle.set(element, { classes: classList, props });
    }
  }

  /**
   * Snapshot the inline style properties currently set on the cell element.
   * Used to diff against the post-render state so renderer-applied styles can
   * be cached and restored on cache hits.
   */
  private snapshotStyles(element: HTMLElement): Map<string, string> {
    const style = element.style;
    const snapshot = new Map<string, string>();
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      snapshot.set(prop, style.getPropertyValue(prop));
    }
    return snapshot;
  }

  /**
   * Compute the inline styles added or changed since {@link snapshotStyles},
   * i.e. the styles the renderer set on the cell element.
   */
  private styleDelta(
    before: Map<string, string>,
    element: HTMLElement
  ): Array<[string, string]> | undefined {
    const style = element.style;
    const delta: Array<[string, string]> = [];
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      const val = style.getPropertyValue(prop);
      if (before.get(prop) !== val) {
        delta.push([prop, val]);
      }
    }
    return delta.length > 0 ? delta : undefined;
  }

  private getCellKey(row: number, col: number): string {
    return `${row}-${col}`;
  }

  /**
   * Recompute the row-span layout for the range from the injected provider. No
   * provider (the default build) means no spanning, so the common path pays
   * nothing. Cleared and rebuilt each pass because spans are window-local, and
   * columns that yield no anchors are dropped.
   */
  private computeSpans(range: VisibleRange): void {
    this.spanInfo.clear();
    if (!this.spanProvider) return;
    const spans = this.spanProvider.getSpans(range, {
      getColumn: (col) => this.getColumn?.(col),
      getData: (row, col) => this.getData(row, col),
      rowCount: this.scroller.rowCount,
    });
    for (const [col, info] of spans) {
      if (info.anchorSpan.size > 0) {
        this.spanInfo.set(col, info);
      }
    }
  }

  /** Whether a cell is hidden under a row-span anchor above it. */
  private isCovered(row: number, col: number): boolean {
    return this.spanInfo.get(col)?.covered.has(row) ?? false;
  }

  /** How many rows the cell at (row, col) spans (1 = no span). */
  private spanAt(row: number, col: number): number {
    return this.spanInfo.get(col)?.anchorSpan.get(row) ?? 1;
  }

  private getFullWidthKey(row: number): string {
    return `${row}-fw`;
  }

  /**
   * Recompute which visible rows render full-width from the injected provider. No
   * provider (the default build) means none, so the common path pays nothing.
   * Cleared and rebuilt each pass since which rows qualify may depend on state.
   */
  private computeFullWidth(range: VisibleRange): void {
    this.fullWidthRows.clear();
    if (!this.fullWidthProvider) return;
    const ctx = {
      getRowData: (r: number) => this.getRowData?.(r),
      rowCount: this.scroller.rowCount,
    };
    for (let row = range.startRow; row < range.endRow; row++) {
      const result = this.fullWidthProvider.getFullWidthRow(row, ctx);
      if (result) this.fullWidthRows.set(row, result);
    }
  }

  /**
   * Draw the full-width rows in the range as one spanning cell each. Rendered only
   * when forced (resize/refresh) or for a row that just scrolled into view — the
   * cell rides the canvas so ordinary scrolling needs no per-frame work.
   */
  private renderFullWidthRows(
    startRow: number,
    endRow: number,
    activeKeys: Set<string>,
    forceRender: boolean
  ): void {
    if (this.fullWidthRows.size === 0) return;
    for (let row = startRow; row < endRow; row++) {
      const result = this.fullWidthRows.get(row);
      if (!result) continue;
      const key = this.getFullWidthKey(row);
      activeKeys.add(key);
      if (forceRender || !this.renderedCells.has(key)) {
        this.renderFullWidthCell(row, key, result);
      }
    }
  }

  /**
   * Render a single full-width cell for `row`: one element spanning the whole
   * content width (all columns), drawn in the scrolling cells container with the
   * provider's renderer/classes/style. No column-level, row-style or cell-style
   * hooks apply — a full-width row is a distinct band, styled by its provider.
   */
  private renderFullWidthCell(row: number, key: string, result: FullWidthRowResult): void {
    const colCount = this.scroller.colCount;
    if (colCount <= 0) return;

    const element = this.pool.acquire(key);
    if (!element.classList.contains('zg-cell')) element.classList.add('zg-cell');
    element.classList.add('zg-cell-full-width');

    // Span the whole content width: from the first column's left edge (0) to the
    // last column's right edge. Height/top come from the row itself.
    const first = this.scroller.getCellPosition(row, 0);
    const last = this.scroller.getCellPosition(row, colCount - 1);
    const contentWidth = last.x + last.width;

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const y = first.y + this.scrollYOffset;
    const left = 0;
    const top = Math.round(y * dpr) / dpr;
    const width = Math.round(contentWidth * dpr) / dpr - left;
    const height = Math.round((y + first.height) * dpr) / dpr - top;

    element.style.cssText = `position: absolute; left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px;`;
    element.setAttribute('data-row', row.toString());
    element.setAttribute('data-full-width', 'true');
    element.removeAttribute('data-col');

    // A recycled full-width element may have come from the pin band; return it to
    // the scrolling cells container and drop any pinned-column markers.
    if (element.classList.contains('zg-cell-pinned-col')) {
      element.classList.remove(
        'zg-cell-pinned-col',
        'zg-cell-pinned-col-left',
        'zg-cell-pinned-col-right'
      );
    }
    if (this.cellsContainer && element.parentNode !== this.cellsContainer) {
      this.cellsContainer.appendChild(element);
    }

    // Resolve the renderer: instance, registry name, or the default text renderer.
    let renderer: CellRenderer;
    if (result.renderer && typeof result.renderer === 'object' && 'render' in result.renderer) {
      renderer = result.renderer;
    } else {
      renderer = this.registry.get((result.renderer as string) ?? 'text');
    }

    const rowData = this.getRowData?.(row);
    const params: RenderParams = {
      cell: { row, col: 0 },
      position: first,
      value: result.value !== undefined ? result.value : rowData,
      column: undefined,
      rowData,
      isSelected: false,
      isActive: false,
      isEditing: false,
    };

    // Switching renderer on a recycled element: destroy the previous one first.
    const prevRenderer = this.appliedRenderer.get(element);
    if (prevRenderer && prevRenderer !== renderer) {
      prevRenderer.destroy(element);
    }
    renderer.render(element, params);
    this.appliedRenderer.set(element, renderer);
    this.activeElements.set(key, element);
    this.renderedCells.set(key, 'full-width');

    if (result.classes && result.classes.length > 0) {
      element.classList.add(...result.classes);
    }
    if (result.style) {
      for (const [prop, val] of Object.entries(result.style)) {
        element.style.setProperty(prop, val);
      }
    }
  }
}
