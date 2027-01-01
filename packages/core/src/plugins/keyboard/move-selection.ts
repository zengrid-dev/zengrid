import type { GridStore } from '../../reactive/types';
import type { CellRef } from '../../types';
import type { KeyboardPluginOptions } from './keyboard-plugin';
import { resolveAnchorViewRow, viewSpanToDataRuns } from '../selection/view-span';
import type { ViewAnchor } from '../selection/view-span';

export function moveSelection(
  store: GridStore,
  pluginOpts: KeyboardPluginOptions | undefined,
  scrollIntoView: (cell: CellRef) => void
) {
  let anchor: ViewAnchor | null = null;

  function toDataRow(viewRow: number): number {
    const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
    return viewIndices?.[viewRow] ?? viewRow;
  }

  function setActive(cell: CellRef, extend: boolean): void {
    const state = pluginOpts?.state;
    const previous = store.hasAction('selection:setActive')
      ? (store.get('selection.active') as CellRef | null)
      : state?.activeCell;
    if (extend && previous && (!anchor || state?.activeCell !== previous)) {
      anchor = { viewRow: previous.row, dataRow: toDataRow(previous.row), col: previous.col };
    }
    if (state) state.activeCell = cell;

    // Selection ranges are stored in source (data) row indices so they
    // survive sort/filter. `state.activeCell` and `selection.active` stay
    // in view coordinates for rendering/editing.
    const dataRow = toDataRow(cell.row);

    if (extend && anchor && store.hasAction('selection:selectDataRuns')) {
      // The shift-span is the set of VIEW rows between the anchor and the
      // cursor; map it to contiguous source runs. A single source interval
      // between the endpoints would select the wrong rows on a
      // sorted/filtered view.
      const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
      const fromViewRow = resolveAnchorViewRow(viewIndices, anchor);
      const runs = viewSpanToDataRuns(viewIndices, fromViewRow, cell.row);
      store.exec('selection:selectDataRuns', runs, anchor.col, cell.col);
    } else if (extend && anchor && store.hasAction('selection:selectRange')) {
      store.exec('selection:selectRange', anchor.dataRow, anchor.col, dataRow, cell.col);
    } else if (store.hasAction('selection:selectCell')) {
      store.exec('selection:selectCell', dataRow, cell.col);
      anchor = { viewRow: cell.row, dataRow, col: cell.col };
    } else {
      anchor = { viewRow: cell.row, dataRow, col: cell.col };
    }

    if (store.hasAction('selection:setActive')) store.exec('selection:setActive', cell);
    // selection:* already refreshes classes via lifecycle; refresh directly when
    // there is no selection plugin so the active-cell highlight still repaints.
    if (
      !store.hasAction('selection:selectCell') &&
      store.hasAction('rendering:refreshSelectionClasses')
    ) {
      store.exec('rendering:refreshSelectionClasses');
    }

    scrollIntoView(cell);
  }

  return setActive;
}
