import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import { SelectionManager } from '../../features/selection';
import type { SelectionMode } from '../../features/selection';
import type { CellRange, CellRef } from '../../types';
import { resolveAnchorViewRow, viewSpanToDataRuns } from './view-span';
import type { DataRowRun, ViewAnchor } from './view-span';

export interface SelectionPluginOptions {
  mode?: SelectionMode;
  selectionType?: 'cell' | 'row' | 'column' | 'range';
  enableMultiSelection?: boolean;
}

export interface SelectionAttachOptions {
  container: HTMLElement;
  selectionType: 'cell' | 'row' | 'column' | 'range';
  enableMultiSelection: boolean;
  rowCount: () => number;
  getDataValue: (row: number, col: number) => any;
  getViewIndices: () => number[] | undefined;
  onCellClick?: (row: number, col: number) => void;
  onCellDoubleClick?: (row: number, col: number) => void;
  onCellContextMenu?: (row: number, col: number, event: MouseEvent) => void;
}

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

      // DOM listener state
      let clickHandler: ((e: MouseEvent) => void) | null = null;
      let dblClickHandler: ((e: MouseEvent) => void) | null = null;
      let contextMenuHandler: ((e: MouseEvent) => void) | null = null;
      let attachedContainer: HTMLElement | null = null;
      let anchorCell: ViewAnchor | null = null;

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
        api.fireEvent('selection:change', { ranges, previousRanges: prev, isSelected: boundIsSelected });
      }

      function parseCellFromEvent(event: MouseEvent): { row: number; col: number } | null {
        const target = event.target as HTMLElement;
        const cell = target.closest('.zg-cell[data-row][data-col]') as HTMLElement;
        if (!cell) return null;
        return {
          row: parseInt(cell.dataset['row'] || '0', 10),
          col: parseInt(cell.dataset['col'] || '0', 10),
        };
      }

      function mapRowToDataIndex(row: number, opts: SelectionAttachOptions): number {
        const viewIndices = opts.getViewIndices();
        if (viewIndices) return viewIndices[row] ?? row;
        return row;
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
          store.set(
            'selection.active',
            selected ? { row: storeDataRowToViewRow(row), col } : null
          );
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
        (runs: DataRowRun[], startCol: number, endCol: number, additive = false, wholeRows = false) => {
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
          // Detach previous if any
          if (attachedContainer) {
            if (clickHandler) attachedContainer.removeEventListener('click', clickHandler);
            if (dblClickHandler) attachedContainer.removeEventListener('dblclick', dblClickHandler);
            if (contextMenuHandler)
              attachedContainer.removeEventListener('contextmenu', contextMenuHandler);
          }

          attachedContainer = opts.container;
          const selType = opts.selectionType;
          const multiSel = opts.enableMultiSelection;

          clickHandler = (event: MouseEvent) => {
            const parsed = parseCellFromEvent(event);
            if (!parsed) return;
            const { row, col } = parsed;
            // data-row is a view index; selection ranges are stored in source
            // (data) indices so they survive sort/filter changes.
            const dataRow = mapRowToDataIndex(row, opts);

            api.fireEvent('cell:click', {
              cell: { row, col },
              value: opts.getDataValue(dataRow, col),
              nativeEvent: event,
            });
            if (opts.onCellClick) opts.onCellClick(row, col);

            // The active cell stays in view coordinates: keyboard navigation and
            // the editing plugin read it as an on-screen position.
            store.exec('selection:setActive', { row, col });

            // Triple-click the first column to select the entire row.
            if (event.detail >= 3 && col === 0) {
              const additiveRow = (event.ctrlKey || event.metaKey) && !!multiSel;
              store.exec('selection:selectRows', dataRow, dataRow, additiveRow);
              anchorCell = { viewRow: row, dataRow, col };
              return;
            }

            const additive = (event.ctrlKey || event.metaKey) && !!multiSel;

            if (event.shiftKey && anchorCell && multiSel) {
              if (selType === 'column') {
                store.exec('selection:selectColumns', anchorCell.col, col, additive);
              } else {
                // The shift-span is the set of VIEW rows between the anchor and
                // the clicked row. Map that span to contiguous source runs —
                // a single source interval between the endpoints would select
                // rows outside the visual span (or miss rows inside it).
                const viewIndices = opts.getViewIndices();
                const fromViewRow = resolveAnchorViewRow(viewIndices, anchorCell);
                const runs = viewSpanToDataRuns(viewIndices, fromViewRow, row);
                store.exec(
                  'selection:selectDataRuns',
                  runs,
                  anchorCell.col,
                  col,
                  additive,
                  selType === 'row'
                );
              }
            } else {
              switch (selType) {
                case 'row':
                  // Toggle: if this row is already selected (non-additive), deselect it
                  if (!additive && mgr.isRowSelected(dataRow)) {
                    store.exec('selection:clear');
                  } else {
                    store.exec('selection:selectRows', dataRow, dataRow, additive);
                  }
                  break;
                case 'column':
                  store.exec('selection:selectColumns', col, col, additive);
                  break;
                case 'range':
                  store.exec('selection:selectRange', dataRow, col, dataRow, col, additive);
                  break;
                default:
                  if (additive) {
                    // Ctrl/Cmd+click toggles the individual cell in a multi-selection
                    store.exec('selection:toggleCell', dataRow, col);
                    // toggleCell records the active cell in the data coordinates it
                    // was called with; re-assert the view-coordinate active cell.
                    store.exec(
                      'selection:setActive',
                      mgr.isSelected(dataRow, col) ? { row, col } : null
                    );
                  } else if (mgr.isSelected(dataRow, col)) {
                    // Plain click on the already-selected cell clears it
                    store.exec('selection:clear');
                  } else {
                    store.exec('selection:selectCell', dataRow, col);
                    store.exec('selection:setActive', { row, col });
                  }
              }
              anchorCell = { viewRow: row, dataRow, col };
            }
          };

          dblClickHandler = (event: MouseEvent) => {
            const parsed = parseCellFromEvent(event);
            if (!parsed) return;
            const dataRow = mapRowToDataIndex(parsed.row, opts);
            api.fireEvent('cell:doubleClick', {
              cell: parsed,
              value: opts.getDataValue(dataRow, parsed.col),
              nativeEvent: event,
            });
            if (opts.onCellDoubleClick) opts.onCellDoubleClick(parsed.row, parsed.col);
          };

          contextMenuHandler = (event: MouseEvent) => {
            const parsed = parseCellFromEvent(event);
            if (!parsed) return;
            const dataRow = mapRowToDataIndex(parsed.row, opts);
            api.fireEvent('cell:contextMenu', {
              cell: parsed,
              value: opts.getDataValue(dataRow, parsed.col),
              nativeEvent: event,
            });
            if (opts.onCellContextMenu) opts.onCellContextMenu(parsed.row, parsed.col, event);
          };

          opts.container.addEventListener('click', clickHandler);
          opts.container.addEventListener('dblclick', dblClickHandler);
          opts.container.addEventListener('contextmenu', contextMenuHandler);
        },
        'selection'
      );

      // --- API ---

      api.register('selection', {
        selectCell: (row: number, col: number, additive?: boolean) =>
          store.exec('selection:selectCell', row, col, additive),
        toggleCell: (row: number, col: number) => store.exec('selection:toggleCell', row, col),
        selectRange: (
          startRow: number,
          startCol: number,
          endRow: number,
          endCol: number,
          additive?: boolean
        ) => store.exec('selection:selectRange', startRow, startCol, endRow, endCol, additive),
        selectRows: (startRow: number, endRow: number, additive?: boolean) =>
          store.exec('selection:selectRows', startRow, endRow, additive),
        selectColumns: (startCol: number, endCol: number, additive?: boolean) =>
          store.exec('selection:selectColumns', startCol, endCol, additive),
        clear: () => store.exec('selection:clear'),
        selectAll: (rowCount: number) => store.exec('selection:selectAll', rowCount),
        setActive: (cell: CellRef | null) => store.exec('selection:setActive', cell),
        getRanges: () => store.get('selection.ranges'),
        getActive: () => store.get('selection.active'),
        isSelected: (row: number, col: number) => mgr.isSelected(row, col),
        isRowSelected: (row: number) => mgr.isRowSelected(row),
        isColumnSelected: (col: number) => mgr.isColumnSelected(col),
        getSelectedRows: () => mgr.getSelectedRows(),
        getSelectedColumns: () => mgr.getSelectedColumns(),
        hasSelection: () => mgr.hasSelection(),
      });

      return {
        teardown: [
          () => {
            if (attachedContainer) {
              if (clickHandler) attachedContainer.removeEventListener('click', clickHandler);
              if (dblClickHandler)
                attachedContainer.removeEventListener('dblclick', dblClickHandler);
              if (contextMenuHandler)
                attachedContainer.removeEventListener('contextmenu', contextMenuHandler);
              attachedContainer = null;
            }
            mgr.destroy();
          },
        ],
      };
    },
  };
}
