import type { GridApi, GridStore } from '../../reactive/types';
import type { CellRef } from '../../types';
import type { RowEditorManager, RowValidator } from '../../editing/row-editor-manager';
import type { EditorManager } from '../../editing/editor-manager';
import type { createEditSession } from './edit-session';

export interface EditingControllers {
  editor: EditorManager | null;
  row: RowEditorManager | null;
  session?: ReturnType<typeof createEditSession>;
}

/** All starts capture their source before the manager can fire any user callback. */
export function registerEditingActions(
  store: GridStore,
  api: GridApi,
  controls: EditingControllers
): void {
  const manager = () => controls.row ?? controls.editor;
  const start = (cell: CellRef, value?: unknown, wholeRow = false, focus?: number) => {
    const { row, editor, session } = controls;
    if (store.get('editing.active') || !manager() || (wholeRow && !row)) return;
    session?.begin(cell.row);
    if (!wholeRow && session && !session.canEdit(cell.col)) {
      session.end();
      return;
    }
    if (row) row.startRowEdit(cell.row, wholeRow ? focus : cell.col, value);
    else editor?.startEdit(cell, value);
    if (manager()?.isEditing?.() !== false) store.set('editing.active', cell);
    else session?.end();
  };
  const stop = (cancel = false) => {
    const { row, editor } = controls;
    if (row) {
      if (cancel) row.cancelRowEdit();
      else row.commitRowEdit();
    } else if (cancel) editor?.cancelEdit?.();
    else editor?.commitEdit?.();
    // A blocked validation leaves the editor open for a retry.
    if (!manager()?.isEditing?.()) store.set('editing.active', null);
  };

  store.action(
    'editing:bind',
    (mgr: EditorManager) => {
      controls.editor = mgr;
    },
    'editing'
  );
  store.action('editing:startEdit', start, 'editing');
  store.action(
    'editing:commitEdit',
    () => {
      if (store.get('editing.active')) stop();
    },
    'editing'
  );
  store.action('editing:cancelEdit', () => stop(true), 'editing');
  store.action(
    'editing:startRowEdit',
    (row: number, focus?: number, value?: unknown) =>
      start({ row, col: focus ?? 0 }, value, true, focus),
    'editing'
  );
  store.action(
    'editing:stopRowEdit',
    (cancel?: boolean) => {
      if (controls.row) stop(cancel);
    },
    'editing'
  );
  store.action(
    'editing:setRowValidator',
    (fn: RowValidator | null) => controls.row?.setRowValidator(fn),
    'editing'
  );

  api.register('editing', {
    startEdit: (cell: CellRef, initialValue?: unknown) =>
      store.exec('editing:startEdit', cell, initialValue),
    commitEdit: () => store.exec('editing:commitEdit'),
    cancelEdit: () => store.exec('editing:cancelEdit'),
    getActive: () => {
      const cell = store.get('editing.active') as CellRef | null;
      return cell && controls.session ? controls.session.displayed(cell.row, cell.col) : cell;
    },
    isEditing: () => store.get('editing.active') !== null,
    startRowEdit: (row: number, focusCol?: number) =>
      store.exec('editing:startRowEdit', row, focusCol),
    stopRowEdit: (cancel?: boolean) => store.exec('editing:stopRowEdit', cancel),
    isEditingRow: () => controls.row?.isEditing() ?? false,
    getEditingRow: () => {
      const row = controls.row?.getEditingRow() ?? null;
      return row !== null && controls.session ? controls.session.displayedRow(row) : row;
    },
    setRowValidator: (fn: RowValidator | null) => store.exec('editing:setRowValidator', fn),
    bind: (mgr: EditorManager) => store.exec('editing:bind', mgr),
    setup: () => store.exec('editing:setup'),
  });
}
