import type { GridStore, GridApi } from '../../reactive/types';
import type { CellRef } from '../../types';
import { isEditableTarget } from './keyboard-nav-utils';
import type { KeyboardPluginOptions } from './keyboard-plugin';
export function keyboardEvents(store: GridStore, api: GridApi, pluginOpts?: KeyboardPluginOptions) {
  function activeCell() {
    return store.hasAction('selection:setActive')
      ? (store.get('selection.active') as CellRef | null)
      : pluginOpts?.state?.activeCell;
  }
  function keyPayload(nativeEvent: KeyboardEvent) {
    const { row, col } = activeCell() ?? { row: 0, col: 0 };
    const view = store.get('rows.viewIndices') as number[] | undefined;
    const column = pluginOpts?.getColumnModel?.()?.getVisibleColumnsInOrder?.()[col] as
      | { dataIndex: number }
      | undefined;
    return {
      cell: { row: view?.[row] ?? row, col: column?.dataIndex ?? col },
      key: nativeEvent.key,
      nativeEvent,
    };
  }
  const handleKeyUp = (event: KeyboardEvent) => {
    if (!isEditableTarget(event.target)) api.fireEvent('key:up', keyPayload(event));
  };
  return { activeCell, keyPayload, handleKeyUp };
}
