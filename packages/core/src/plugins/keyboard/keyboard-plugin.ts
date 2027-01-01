import { keyboardEvents } from './keyboard-events';
import { keyboardScroll } from './keyboard-scroll';
import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { CellRef, GridOptions, GridState } from '../../types';
import { NAV_KEYS, isEditableTarget, nextCell } from './keyboard-nav-utils';
import { moveSelection } from './move-selection';
export interface KeyboardPluginOptions {
  options?: GridOptions;
  state?: GridState;
  container?: HTMLElement;
  getColumnModel?: () => { getVisibleColumnsInOrder?: () => unknown[] } | null;
}

/**
 * KeyboardPlugin - Store-driven keyboard cell navigation.
 *
 * Maintains `state.activeCell` (the single source read by the rendering active-cell
 * highlight and the editing Enter-to-edit guard) and drives selection + scroll-into-view
 * as the active cell moves. Arrow/Page/Home/End move the cursor; Shift extends a range;
 * Ctrl/Cmd+A selects all. Enter/F2 editing is handled by the editing plugin's own keydown.
 */
export function createKeyboardPlugin(pluginOpts?: KeyboardPluginOptions): GridPlugin {
  return {
    name: 'keyboard',
    phase: 46,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      const domCleanups: Array<() => void> = [];

      function colCount(): number {
        const visibleCols = pluginOpts?.getColumnModel?.()?.getVisibleColumnsInOrder?.();
        if (visibleCols) return visibleCols.length;
        const storeCols = store.get('columns.visible') as unknown[] | undefined;
        if (Array.isArray(storeCols)) return storeCols.length;
        return pluginOpts?.options?.colCount ?? pluginOpts?.options?.columns?.length ?? 0;
      }

      function rowCount(): number {
        const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
        if (Array.isArray(viewIndices)) return viewIndices.length;
        const stateRows = pluginOpts?.state?.data?.length;
        if (typeof stateRows === 'number' && stateRows > 0) return stateRows;
        return pluginOpts?.options?.rowCount ?? 0;
      }

      const { scrollIntoView, pageStep, getScroller } = keyboardScroll(store, api);
      const setActive = moveSelection(store, pluginOpts, scrollIntoView);
      const { activeCell, keyPayload, handleKeyUp } = keyboardEvents(store, api, pluginOpts);
      const handleKeyDown = (event: KeyboardEvent): void => {
        const state = pluginOpts?.state;
        if (!state || state.editingCell) return;
        if (isEditableTarget(event.target)) return;

        let prevented = false;
        api.fireEvent('key:down', {
          ...keyPayload(event),
          preventDefault: () => {
            prevented = true;
            event.preventDefault();
          },
        });
        if (prevented || event.defaultPrevented) return;
        const cmd = event.ctrlKey || event.metaKey;
        const key = event.key;

        if (cmd && (key === 'z' || key === 'Z')) {
          const action = event.shiftKey ? 'undoRedo:redo' : 'undoRedo:undo';
          if (store.hasAction(action)) {
            event.preventDefault();
            store.exec(action);
          }
          return;
        }

        if (cmd && (key === 'y' || key === 'Y') && !event.shiftKey) {
          if (store.hasAction('undoRedo:redo')) {
            event.preventDefault();
            store.exec('undoRedo:redo');
          }
          return;
        }

        const rows = rowCount();
        const cols = colCount();
        if (rows <= 0 || cols <= 0) return;

        if (cmd && (key === 'a' || key === 'A')) {
          if (store.hasAction('selection:selectAll')) {
            store.exec('selection:selectAll', rows);
            event.preventDefault();
          }
          return;
        }

        if (!NAV_KEYS.has(key)) return;

        const active = activeCell();
        if (!active) {
          setActive({ row: 0, col: 0 }, false);
          event.preventDefault();
          return;
        }

        let target: CellRef | null;
        if (cmd && key === 'Home') {
          target = { row: 0, col: 0 };
        } else if (cmd && key === 'End') {
          target = { row: rows - 1, col: cols - 1 };
        } else {
          const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
          const step =
            key === 'PageUp' || key === 'PageDown' ? pageStep(getScroller(), scrollContainer) : 1;
          target = nextCell(key, active, step, rows, cols);
        }

        if (!target) return;
        event.preventDefault();
        if (target === active) return;
        setActive(target, event.shiftKey);
      };

      const focusOnCellClick = (event: MouseEvent): void => {
        const container = pluginOpts?.container;
        const state = pluginOpts?.state;
        if (!container || (state && state.editingCell)) return;
        const cell = (event.target as HTMLElement).closest('.zg-cell');
        // Scrolling the grid into view on mousedown moves the cell before mouseup.
        if (cell) container.focus({ preventScroll: true });
      };

      store.action(
        'keyboard:setup',
        () => {
          const container = pluginOpts?.container;
          if (!container) return;

          if (!container.hasAttribute('tabindex')) {
            container.setAttribute('tabindex', '0');
          }

          container.addEventListener('keyup', handleKeyUp);
          domCleanups.push(() => container.removeEventListener('keyup', handleKeyUp));
          container.addEventListener('keydown', handleKeyDown);
          container.addEventListener('mousedown', focusOnCellClick);
          domCleanups.push(() => container.removeEventListener('keydown', handleKeyDown));
          domCleanups.push(() => container.removeEventListener('mousedown', focusOnCellClick));
        },
        'keyboard'
      );

      api.register('keyboard', {
        setActiveCell: (cell: CellRef) => setActive(cell, false),
        getActiveCell: () => activeCell() ?? null,
      });

      return { teardown: [() => domCleanups.forEach((fn) => fn())] };
    },
  };
}
