import type { ColumnModel } from '../../features/columns/column-model';
import { defaultConstraints } from '../../features/columns/column-definition';
import { ColumnResizeManager } from '../../features/column-resize';
import type { GridStore } from '../../reactive/types';
import { resolveHeaderConfig } from '../../rendering/headers/header-config-resolver';
import type { VirtualScroller } from '../../rendering/virtual-scroller';
import type { ColumnDef } from '../../types';
import { resolveHeaderHeight } from '../header/header-types';
import type { ColumnPluginOptions } from './column-plugin';

export function seedColumnWidths(columns: ColumnDef[], colWidth: number | number[]): ColumnDef[] {
  return columns.map((def, index) => {
    if (def.width != null) return def;
    const seed = Array.isArray(colWidth) ? colWidth[index] : colWidth;
    return seed != null ? { ...def, width: seed } : def;
  });
}

/** Header padding plus measured text, icons, indicators and inter-element gaps. */
class HeaderMeasurement {
  private element?: HTMLElement;

  width(def: ColumnDef | undefined): number | undefined {
    if (!def) return undefined;
    const config = resolveHeaderConfig(def.header, def);
    if (!this.element) {
      this.element = document.createElement('div');
      this.element.style.cssText =
        'position:absolute;visibility:hidden;white-space:nowrap;font-family:inherit;' +
        'font-size:inherit;font-weight:600';
      document.body.appendChild(this.element);
    }
    this.element.textContent = config.text;
    const gap = 4;
    const padding = 24 + 12;
    return (
      this.element.offsetWidth +
      padding +
      (config.leadingIcon ? 18 + gap : 0) +
      (config.trailingIcon ? 18 + gap : 0) +
      (config.sortIndicator?.show ? 16 + gap : 0) +
      (config.filterIndicator?.show ? 18 + gap : 0)
    );
  }

  destroy(): void {
    this.element?.remove();
    this.element = undefined;
  }
}

export function setColumnWidth(
  model: ColumnModel | null,
  scroller: VirtualScroller,
  store: GridStore,
  col: number,
  width: number
): void {
  if (model) {
    const state = model.getVisibleColumnsInOrder()[col];
    if (state) model.setWidth(state.id, width);
  } else {
    scroller.updateColWidth(col, width);
    store.exec('rendering:updateCanvasSize');
    store.exec('rendering:refresh');
  }
}

export function createColumnResize(
  model: ColumnModel | null,
  scroller: VirtualScroller,
  store: GridStore,
  { options, events, getDataAccessor }: ColumnPluginOptions
) {
  const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
  const measure = new HeaderMeasurement();
  // Resolve display positions once per layout, outside the auto-fit sampling loop.
  let columns = model?.getVisibleColumnsInOrder();
  const visible = (index: number) => columns?.[index];
  const definition = (index: number) =>
    model ? visible(index)?.definition : options.columns?.[index];
  const config = options.columnResize;
  const manager = new ColumnResizeManager({
    events,
    colCount: () => (model ? model.getVisibleCount() : options.colCount),
    getColOffset: (col) => scroller.getColOffset(col),
    getColWidth: (col) => scroller.getColWidth(col),
    onWidthChange: (col, width) => setColumnWidth(model, scroller, store, col, width),
    getValue: (row, col) => {
      const index = model ? visible(col)?.dataIndex : col;
      if (index === undefined) return undefined;
      const data = getDataAccessor();
      return data?.getDisplayValue ? data.getDisplayValue(row, index) : data?.getValue(row, index);
    },
    rowCount: options.rowCount,
    resizeZoneWidth: config?.resizeZoneWidth,
    defaultConstraints: { minWidth: config?.defaultMinWidth, maxWidth: config?.defaultMaxWidth },
    constraintProvider: model
      ? (col) => {
          const state = visible(col);
          return (state && model.getConstraints(state.id)) ?? defaultConstraints;
        }
      : undefined,
    isColumnResizable: (col) => definition(col)?.resizable !== false,
    autoFitSampleSize: config?.autoFitSampleSize,
    autoFitPadding: config?.autoFitPadding,
    getFullHeaderWidth: (col) => measure.width(definition(col)),
    skipHeaderOnAutoSize: config?.skipHeaderOnAutoSize,
    showHandles: config?.showHandles,
    showPreview: config?.showPreview,
    onColumnWidthsChange: options.onColumnWidthsChange,
    getScrollLeft: () => scrollContainer?.scrollLeft ?? 0,
    getHeaderHeight: () => resolveHeaderHeight(options),
    getViewportHeight: () => scrollContainer?.clientHeight ?? 0,
  });
  return {
    manager,
    refreshColumns() {
      columns = model?.getVisibleColumnsInOrder();
    },
    destroy() {
      manager.destroy();
      measure.destroy();
    },
  };
}
