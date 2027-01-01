import { registerSelectionApi } from './register';
import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import { SelectionManager } from '../../features/selection';
import type { SelectionMode } from '../../features/selection';
import type { CellRange, CellRef } from '../../types';
import type { DataRowRun } from './view-span';

export interface SelectionPluginOptions {
  mode?: SelectionMode;
  selectionType?: 'cell' | 'row' | 'column' | 'range';
  enableMultiSelection?: boolean;
}

import { attachCellEvents, type SelectionAttachOptions } from './cell-events';
export type { SelectionAttachOptions } from './cell-events';

/**
 * SelectionPlugin - Manages selection state and cell interaction DOM events.
 *
 * Selection ranges reference rows by data index (into rows.raw),
 * so they survive sort/filter changes.
 */
export function createSelectionPlugin(options?: SelectionPluginOptions): GridPlugin {
  return {
    name: 'selection',
    phase: 40,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      store.extend('selection.ranges', [] as CellRange[], 'selection', 40);
      store.extend('selection.active', null as CellRef | null, 'selection', 40);

      const mode: SelectionMode = options?.enableMultiSelection
        ? 'multiple'
        : (options?.mode ?? 'single');

      const mgr = new SelectionManager({
        mode,
        enableRowSelection: true,
        enableColumnSelection: true,
      });

      let detach: (() => void) | undefined;

      const boundIsSelected = mgr.isSelected.bind(mgr);

      // The store's pipeline mapping (available to programmatic callers that
      // pass source rows, unlike the DOM handlers which get it via attach opts).
      function storeDataRowToViewRow(dataRow: number): number {
        const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
        if (!viewIndices) return dataRow;
        const viewRow = viewIndices.indexOf(dataRow);
        return viewRow >= 0 ? viewRow : dataRow;
      }

      function syncToStore(): void {
        const ranges = mgr.getSelectedRanges().map((r) => ({
          startRow: r.startRow,
          endRow: r.endRow,
          startCol: r.startCol,
          endCol: r.endCol,
        }));
        const prev = store.get('selection.ranges') as CellRange[];
        store.set('selection.ranges', ranges);
        api.fireEvent('selection:change', {
          ranges,
          previousRanges: prev,
          isSelected: boundIsSelected,
        });
      }

      // --- Actions ---

      store.action(
        'selection:selectCell',
        (row: number, col: number, additive = false) => {
          if (mode === 'single' || !additive) mgr.clearSelection();
          mgr.selectCell(row, col, additive);
          // `row` is a source index; the active cell is tracked in view
          // coordinates for rendering/editing.
          store.set('selection.active', { row: storeDataRowToViewRow(row), col });
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:toggleCell',
        (row: number, col: number) => {
          const selected = mgr.toggleCell(row, col);
          store.set('selection.active', selected ? { row: storeDataRowToViewRow(row), col } : null);
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:selectRange',
        (startRow: number, startCol: number, endRow: number, endCol: number, additive = false) => {
          mgr.selectRange(startRow, startCol, endRow, endCol, additive);
          syncToStore();
        },
        'selection'
      );

      // Select an explicit set of contiguous source-row runs (one range per
      // run). This is how a shift-span over a sorted/filtered view is stored:
      // the caller maps the visual span to runs via viewSpanToDataRuns.
      store.action(
        'selection:selectDataRuns',
        (
          runs: DataRowRun[],
          startCol: number,
          endCol: number,
          additive = false,
          wholeRows = false
        ) => {
          if (mode === 'single' || !additive) mgr.clearSelection();
          for (const run of runs) {
            if (wholeRows) mgr.selectRows(run.startRow, run.endRow, true);
            else mgr.selectRange(run.startRow, startCol, run.endRow, endCol, true);
          }
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:selectRows',
        (startRow: number, endRow: number, additive = false) => {
          mgr.selectRows(startRow, endRow, additive);
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:selectColumns',
        (startCol: number, endCol: number, additive = false) => {
          mgr.selectColumns(startCol, endCol, additive);
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:clear',
        () => {
          mgr.clearSelection();
          store.set('selection.active', null);
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:selectAll',
        (rowCount: number) => {
          if (rowCount <= 0) return;
          mgr.selectRows(0, rowCount - 1, false);
          syncToStore();
        },
        'selection'
      );

      store.action(
        'selection:setActive',
        (cell: CellRef | null) => {
          store.set('selection.active', cell);
        },
        'selection'
      );

      store.action(
        'selection:attach',
        (opts: SelectionAttachOptions) => {
          detach?.();
          detach = attachCellEvents(api, opts, store, mgr);
        },
        'selection'
      );

      // --- API ---

      registerSelectionApi(store, api, mgr);
      return {
        teardown: [
          () => {
            detach?.();
            mgr.destroy();
          },
        ],
      };
    },
  };
}
