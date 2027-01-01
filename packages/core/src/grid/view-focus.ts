import type { CellRef } from '../types';
import type { SlimGridContext } from './grid-context';

/** Keep focus on the source record when a patch (not a user sort) changes the view. */
export function registerViewFocus({ store, state, engineBridge }: SlimGridContext): void {
  store.action(
    'core:restoreFocus',
    (before: readonly number[]) => {
      const remap = (cell: CellRef | null): CellRef | null => {
        if (!cell || !engineBridge) return cell;
        const source = before[cell.row];
        if (source === undefined) return null;
        const row = engineBridge.mutations.coords.sourceToViewRow(source);
        if (row === cell.row) return cell;
        return row < 0 ? null : { row, col: cell.col };
      };
      if (store.hasAction('selection:setActive')) {
        const active = store.getUnphased('selection.active') as CellRef | null;
        const mapped = remap(active);
        if (active !== mapped) store.exec('selection:setActive', mapped);
      }
      state.activeCell = remap(state.activeCell);
    },
    'core'
  );
}
