import { gridAdapter, type Zengrid } from '@zengrid/core';

type Emit = (name: string, value: unknown) => void;
const nameOf = (handler: string) => handler[2].toLowerCase() + handler.slice(3);
const events = Object.values(gridAdapter.EVENT_PROP_MAP);
export const emits = [
  ...events.map(nameOf),
  'ready',
  'dataReplace',
  'engineChange',
  'update:sortState',
  'update:filterState',
  'update:selection',
  'update:data',
  'update:currentPage',
];

export function listeners(emit: Emit, grid: () => Zengrid | null, wantsData: () => boolean) {
  let pending: Zengrid | null = null;
  // An ignored update must not hold an entire dataset in memory.
  let published: WeakSet<object> | undefined;

  function changed() {
    const owner = grid();
    if (!owner || owner === pending || !wantsData() || owner.getDataMode() !== 'frontend') return;
    pending = owner;
    // Engine notifications can precede the backing-array write. Batch the entire transaction.
    queueMicrotask(() => {
      if (pending !== owner || grid() !== owner) return;
      pending = null;
      const rows = owner.getStore().get('rows.raw') as unknown[][];
      const snapshot = gridAdapter.publishRowSnapshot(rows);
      published = new WeakSet([snapshot]);
      emit('update:data', snapshot);
    });
  }
  const handlers: gridAdapter.ZenGridProps = Object.fromEntries(
    events.map((handler) => {
      const name = nameOf(handler);
      return [
        handler,
        (value: unknown) => {
          emit(name, value);
          const g = grid();
          if (!g) return;
          if (name === 'sortChange') emit('update:sortState', g.sort.getState());
          if (name === 'filterChange') emit('update:filterState', g.filter.getState());
          if (name === 'selectionChange') emit('update:selection', g.selection.getRanges());
          if (
            [
              'editCommit',
              'editRowCommit',
              'rowInsert',
              'rowDelete',
              'rowMove',
              'dataChange',
            ].includes(name)
          )
            changed();
        },
      ];
    })
  );
  handlers.onDataReplace = (e) => emit('dataReplace', e);
  handlers.onEngineChange = (e) => {
    emit('engineChange', e);
    changed();
  };
  return {
    handlers,
    accept(data: unknown) {
      // Only the next data replacement can acknowledge the current batch.
      const echoed = Array.isArray(data) && !!published?.has(data);
      published = undefined;
      return echoed;
    },
  };
}
