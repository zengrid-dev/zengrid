import type { ColumnConstraints } from '../../features/column-resize';
import type { ColumnModel } from '../../features/columns';
import type { ColumnStateSnapshot } from '../../types';
import type { SlimGridContext } from '../grid-context';

export interface ColumnApi {
  attachResize(headerElement: HTMLElement): void;
  detachResize(): void;
  resize(col: number, width: number): void;
  autoFit(col: number): void;
  autoFitAll(): void;
  setConstraints(col: number, constraints: ColumnConstraints): void;
  updateResizeHandles(): void;
  attachDrag(headerElement: HTMLElement): void;
  detachDrag(): void;
  isDragging(): boolean;
  /** Read current column width/visibility/order state via the column plugin. */
  getState(): ColumnStateSnapshot[];
  /** Apply column width/visibility/order state via the column plugin without touching sort/filter state. */
  applyState(
    state: ColumnStateSnapshot[],
    options?: { applyWidth?: boolean; applyVisibility?: boolean; applyOrder?: boolean }
  ): void;
  /**
   * The live column model — the low-level layout primitive (widths, visibility,
   * order, pin state). Basic width/visibility/order snapshots are available via
   * `getState()` and `applyState()`; full persisted state management (presets,
   * pin state, migrations) lives in `@zengrid/enterprise`'s `ColumnStateManager`.
   */
  getModel(): ColumnModel | null;
}

export function createColumnApi(ctx: SlimGridContext): ColumnApi {
  return {
    attachResize(headerElement: HTMLElement): void {
      ctx.store.exec('column:attachResize', headerElement);
    },

    detachResize(): void {
      ctx.store.exec('column:detachResize');
    },

    resize(col: number, width: number): void {
      ctx.store.exec('column:resizeColumn', col, width);
    },

    autoFit(col: number): void {
      ctx.store.exec('column:autoFit', col);
    },

    autoFitAll(): void {
      ctx.store.exec('column:autoFitAll');
    },

    setConstraints(col: number, constraints: ColumnConstraints): void {
      ctx.store.exec('column:setConstraints', col, constraints);
    },

    updateResizeHandles(): void {
      ctx.store.exec('column:updateResizeHandles');
    },

    attachDrag(headerElement: HTMLElement): void {
      ctx.store.exec('column:attachDrag', headerElement);
    },

    detachDrag(): void {
      ctx.store.exec('column:detachDrag');
    },

    isDragging(): boolean {
      const api = ctx.gridApi.getMethod('column', 'isDragging');
      return api ? api() : false;
    },

    getState(): ColumnStateSnapshot[] {
      const api = ctx.gridApi.getMethod('column', 'getState');
      return api ? api() : [];
    },

    applyState(
      state: ColumnStateSnapshot[],
      options?: { applyWidth?: boolean; applyVisibility?: boolean; applyOrder?: boolean }
    ): void {
      const api = ctx.gridApi.getMethod('column', 'applyState');
      if (api) api(state, options);
    },

    getModel(): ColumnModel | null {
      const api = ctx.gridApi.getMethod('column', 'getModel');
      return api ? api() : null;
    },
  };
}
