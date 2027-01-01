import type { ChangeDetectorRef, NgZone, OutputEmitterRef } from '@angular/core';
import type { CellRange, FilterModel, GridOptions, GridPlugin, SortState, Zengrid } from '@zengrid/core';
import { EVENT_MAP, HIGH_FREQUENCY_EVENTS } from '../utils/event-map';
import type { ZenGridSignalController } from './zen-grid-signals';

export interface EventBinding {
  event: string;
  handler: (payload: any) => void;
}

export interface GridEventSyncCallbacks {
  onSelection: (ranges: CellRange[]) => void;
  onSort: (sortState: SortState[]) => void;
  onFilter: (filterState: FilterModel[]) => void;
}

export function applySelectionRanges(grid: Zengrid, ranges: readonly CellRange[]): void {
  grid.selection.clear();
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    grid.selection.selectRange(r.startRow, r.startCol, r.endRow, r.endCol, i > 0);
  }
}

export function installMissingGridPlugins(grid: Zengrid, plugins: readonly GridPlugin[]): void {
  const host = grid.getPluginHost();
  for (const plugin of plugins) {
    if (!host.has(plugin.name)) {
      grid.usePlugin(plugin);
    }
  }
}

export function wireGridEvents(
  grid: Zengrid,
  outputMap: Record<string, OutputEmitterRef<any>>,
  signalCtrl: ZenGridSignalController,
  ngZone: NgZone,
  cdr: ChangeDetectorRef,
  sync: GridEventSyncCallbacks,
): EventBinding[] {
  const bindings: EventBinding[] = [];

  for (const [gridEvent, outputName] of Object.entries(EVENT_MAP)) {
    const outputRef = outputMap[outputName];
    if (!outputRef) continue;
    const isHighFreq = HIGH_FREQUENCY_EVENTS.has(gridEvent as keyof typeof EVENT_MAP);

    const handler = (payload: any) => {
      signalCtrl.onGridEvent(gridEvent, payload, grid);
      if (isHighFreq) {
        outputRef.emit(payload);
        return;
      }
      ngZone.run(() => {
        outputRef.emit(payload);
        if (gridEvent === 'selection:change' && payload?.ranges) {
          sync.onSelection(payload.ranges);
        } else if (gridEvent === 'sort:change' && payload?.sortState) {
          sync.onSort(payload.sortState);
        } else if (gridEvent === 'filter:change' && payload?.filterState) {
          sync.onFilter(payload.filterState);
        }
        cdr.markForCheck();
      });
    };

    grid.on(gridEvent as any, handler);
    bindings.push({ event: gridEvent, handler });
  }

  return bindings;
}

export function teardownGridInstance(
  grid: Zengrid | null,
  bindings: EventBinding[],
  signalCtrl: ZenGridSignalController,
): void {
  signalCtrl.disconnect();
  if (grid) {
    for (const { event, handler } of bindings) {
      grid.off(event as any, handler);
    }
    grid.destroy();
  }
  bindings.length = 0;
  signalCtrl.reset();
}

export function buildInitialGridOptions(
  globalConfig: Partial<GridOptions> | null,
  rowCount: number,
  colCount: number,
  optionalOptions: Partial<GridOptions>,
  rowHeight: number | number[],
  colWidth: number | number[],
  columns?: GridOptions['columns'],
): GridOptions {
  return {
    ...(globalConfig ?? {}),
    rowCount,
    colCount,
    ...optionalOptions,
    rowHeight,
    colWidth,
    ...(columns !== undefined ? { columns } : {}),
    autoRender: false,
  };
}
