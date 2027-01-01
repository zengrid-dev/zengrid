import {
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from 'vue';
import {
  buildGridDiffSnapshot,
  EMPTY_DIFF_SNAPSHOT,
  EMPTY_PATCHES,
  type Zengrid,
  type GridEvents,
  type GridPatch,
} from '@zengrid/core';

type Source = MaybeRefOrGetter<Zengrid | null | undefined>;

export function useGridInstance(): ShallowRef<Zengrid | null> {
  const instance = shallowRef<Zengrid | null>(null);
  watch(
    instance,
    (grid, _, cleanup) => {
      if (!grid) return;
      cleanup(
        grid.on('destroy', () => {
          if (instance.value === grid) instance.value = null;
        })
      );
    },
    { flush: 'sync' }
  );
  // A parent scope stops before Vue destroys its child grid.
  onScopeDispose(() => {
    instance.value = null;
  }, true);
  return instance;
}

function observe<T>(
  source: Source,
  fallback: T,
  attach: (grid: Zengrid, set: (v: T) => void) => Array<() => void>
) {
  const value = shallowRef<T>(fallback);
  watch(
    () => toValue(source),
    (grid, _, onCleanup) => {
      value.value = fallback;
      if (!grid) return;
      const subscriptions = attach(grid, (v) => {
        value.value = v;
      });
      onCleanup(() => subscriptions.forEach((off) => off()));
    },
    { immediate: true, flush: 'sync' }
  );
  return value as Readonly<ShallowRef<T>>;
}

type PatchRef = Readonly<ShallowRef<readonly GridPatch[]>>;

function patches(source: Source, key: 'changes' | 'proposals' | 'errors') {
  return observe(source, EMPTY_PATCHES, (grid, set) => [grid.signals[key].subscribe(set)]);
}
export function useGridChanges(source: Source): PatchRef {
  return patches(source, 'changes');
}
export function useGridProposals(source: Source): PatchRef {
  return patches(source, 'proposals');
}
export function useGridErrors(source: Source): PatchRef {
  return patches(source, 'errors');
}

export function useGridDiff(source: Source) {
  return observe(source, EMPTY_DIFF_SNAPSHOT, (grid, set) => {
    const update = () =>
      set(buildGridDiffSnapshot(grid.signals.changes.peek(), grid.signals.revision.peek()));
    update();
    return [grid.onEngineChange(update)];
  });
}

function readState(grid?: Zengrid, loading = grid?.getDataStatus().isLoading ?? false) {
  return {
    loading,
    isEditing: grid?.editing.isEditing() ?? false,
    canUndo: grid?.undoRedo.canUndo() ?? false,
    canRedo: grid?.undoRedo.canRedo() ?? false,
    displayedRowCount: grid?.rows.getDisplayedRowCount() ?? 0,
    rowCount: grid?.rows.getSourceRowCount() ?? 0,
    isDirty: grid?.signals.isDirty.peek() ?? false,
    pendingCount: grid?.signals.pendingCount.peek() ?? 0,
    errorCount: grid?.signals.errorCount.peek() ?? 0,
    conflictCount: grid?.signals.conflictCount.peek() ?? 0,
    dirtyRowCount: grid?.signals.dirtyRowCount.peek() ?? 0,
    revision: grid?.signals.revision.peek() ?? 0,
  };
}
export type VueGridState = Readonly<ReturnType<typeof readState>>;

export function useGridState(source: Source) {
  return observe<VueGridState>(source, readState(), (grid, set) => {
    let state = readState(grid);
    set(state);
    function update(loading = state.loading) {
      const next = readState(grid, loading);
      const keys = Object.keys(next) as (keyof VueGridState)[];
      if (keys.some((k) => next[k] !== state[k])) set((state = next));
    }
    const events: (keyof GridEvents)[] = [
      'edit:start',
      'edit:end',
      'edit:rowStart',
      'edit:rowCommit',
      'edit:rowCancel',
      'undo-redo:change',
      'filter:change',
      'sort:change',
      'data:load',
      'render:end',
      'row:insert',
      'row:delete',
    ];
    return [
      ...events.map((e) => grid.on(e, () => update())),
      grid.onEngineChange(() => update()),
      grid.onDataReplace(() => update()),
      grid.on('loading:start', () => update(true)),
      grid.on('loading:end', () => update(false)),
    ];
  });
}
