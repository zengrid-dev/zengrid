import type { GridApi, GridStore } from '../../reactive/types';
import type { SelectionManager } from '../../features/selection';
import { resolveAnchorViewRow, viewSpanToDataRuns, type ViewAnchor } from './view-span';

export interface SelectionAttachOptions {
  container: HTMLElement;
  selectionType: 'cell' | 'row' | 'column' | 'range';
  enableMultiSelection: boolean;
  rowCount: () => number;
  getDataValue: (row: number, col: number) => any;
  getDataCol?: (col: number) => number;
  getViewIndices: () => number[] | undefined;
  onCellClick?: (row: number, col: number) => void;
  onCellDoubleClick?: (row: number, col: number) => void;
  onCellContextMenu?: (row: number, col: number, event: MouseEvent) => void;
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

export function attachCellEvents(
  api: GridApi,
  opts: SelectionAttachOptions,
  store?: GridStore,
  mgr?: SelectionManager
) {
  let anchorCell: ViewAnchor | null = null;
  const { container, selectionType: selType, enableMultiSelection: multiSel } = opts;
  function handle(event: MouseEvent) {
    const parsed = parseCellFromEvent(event);
    if (!parsed) return;
    const { row, col } = parsed;
    const view = opts.getViewIndices();
    const dataRow = view ? view[row] : row;
    if (dataRow === undefined) return;
    const dataCol = opts.getDataCol?.(col) ?? col;
    const payload = {
      cell: { row: dataRow, col: dataCol },
      value: opts.getDataValue(dataRow, dataCol),
      nativeEvent: event,
    };
    if (event.type === 'dblclick') {
      api.fireEvent('cell:doubleClick', payload);
      opts.onCellDoubleClick?.(dataRow, dataCol);
      return;
    }
    if (event.type === 'contextmenu') {
      api.fireEvent('cell:contextMenu', payload);
      opts.onCellContextMenu?.(dataRow, dataCol, event);
      return;
    }
    api.fireEvent('cell:click', payload);
    opts.onCellClick?.(dataRow, dataCol);
    if (!store || !mgr) return;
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
            store.exec('selection:setActive', mgr.isSelected(dataRow, col) ? { row, col } : null);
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
  }
  const events = ['click', 'dblclick', 'contextmenu'] as const;
  for (const type of events) container.addEventListener(type, handle);
  return () => {
    for (const type of events) container.removeEventListener(type, handle);
  };
}
