import type { GridStore } from '../../reactive/types';
import type { CellRef, GridOptions, GridState } from '../../types';

export function attachEditingGestures(
  store: GridStore,
  options: GridOptions,
  state: GridState,
  container: HTMLElement,
  scrollContainer: HTMLElement,
  mapViewColToDataCol: (col: number) => number,
  canWrite: (index: number) => boolean,
  domCleanups: Array<() => void>
): void {
  // Resolve the editable column under a pointer event's cell, or null.
  const editableCellFromEvent = (event: MouseEvent): { row: number; col: number } | null => {
    const target = event.target as HTMLElement;
    const cell = target.closest('.zg-cell[data-row][data-col]') as HTMLElement;
    if (!cell) return null;
    const row = parseInt(cell.dataset['row'] || '0', 10);
    const col = parseInt(cell.dataset['col'] || '0', 10);
    const dataCol = mapViewColToDataCol(col);
    const column = options.columns?.[dataCol];
    if (!column?.editable || !column.editor || !canWrite(dataCol)) return null;
    return { row, col };
  };

  // Dblclick to start editing
  const dblclickHandler = (event: MouseEvent) => {
    const cell = editableCellFromEvent(event);
    if (!cell) return;
    event.preventDefault();
    event.stopPropagation();
    store.exec('editing:startEdit', cell);
  };
  scrollContainer.addEventListener('dblclick', dblclickHandler);
  domCleanups.push(() => scrollContainer.removeEventListener('dblclick', dblclickHandler));

  // Single click to start editing (opt-in)
  if (options.editing?.singleClick) {
    const clickHandler = (event: MouseEvent) => {
      if (state.editingCell) return;
      const cell = editableCellFromEvent(event);
      if (!cell) return;
      store.exec('editing:startEdit', cell);
    };
    scrollContainer.addEventListener('click', clickHandler);
    domCleanups.push(() => scrollContainer.removeEventListener('click', clickHandler));
  }

  // The active cell for keyboard-driven editing. `selection.active` is
  // updated by both mouse clicks and keyboard navigation, so it reflects
  // the cell the user last landed on; fall back to state.activeCell.
  const getActiveCell = (): CellRef | null =>
    (store.get('selection.active') as CellRef | null) ?? state.activeCell;

  // Keyboard: Enter opens the editor on the active cell; typing a
  // printable character opens it seeded with that character (opt-in).
  const keydownHandler = (event: KeyboardEvent) => {
    // The manager may have closed the editor while this same Enter key bubbles.
    if (event.defaultPrevented || (event.target as Element)?.closest?.('.zg-editor-container'))
      return;
    const activeCell = getActiveCell();
    if (!activeCell || state.editingCell) return;

    const dataCol = mapViewColToDataCol(activeCell.col);
    const column = options.columns?.[dataCol];
    if (!column?.editable || !column.editor || !canWrite(dataCol)) return;

    if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      if (options.editing?.enterStartsEditing === false) return;
      event.preventDefault();
      event.stopPropagation();
      store.exec('editing:startEdit', activeCell);
      return;
    }

    if (
      options.editing?.typeToEdit &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      event.stopPropagation();
      store.exec('editing:startEdit', activeCell, event.key);
    }
  };
  container.addEventListener('keydown', keydownHandler);
  domCleanups.push(() => container.removeEventListener('keydown', keydownHandler));
}
