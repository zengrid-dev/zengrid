import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { Zengrid } from '@zengrid/core';
import {
  buildGridDiffSnapshot,
  EMPTY_DIFF_SNAPSHOT,
  EMPTY_PATCHES,
  type GridDiffEntry,
  type GridDiffSnapshot,
  type GridPatch,
} from './diff-snapshot';

export { buildGridDiffSnapshot };
export type { GridPatch, GridDiffEntry, GridDiffSnapshot };

type SignalLike<T> = {
  peek(): T;
  subscribe(fn: (value: T) => void): () => void;
};

export function useGridInstance() {
  return useState<Zengrid | null>(null);
}

// A parent that reads ref.current during its initial render sees null. Re-read
// once after layout. Callback refs via useGridInstance also track replacements.
function useInitialGridRead(missing: boolean) {
  const [pending, setPending] = useState(missing);
  useEffect(() => {
    if (pending) setPending(false);
  }, [pending]);
}

const NOOP_UNSUBSCRIBE = () => {};

function subscribeSignal<T>(signal: SignalLike<T>, onStoreChange: () => void): () => void {
  // `@preact/signals-core` invokes subscribe listeners synchronously once on
  // registration; skip that initial call because `useSyncExternalStore` reads
  // `getSnapshot` itself.
  let isFirst = true;
  return signal.subscribe(() => {
    if (isFirst) {
      isFirst = false;
      return;
    }
    onStoreChange();
  });
}

function useReadonlySignal<T>(signal: SignalLike<T> | undefined, fallback: T): T {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      signal ? subscribeSignal(signal, onStoreChange) : NOOP_UNSUBSCRIBE,
    [signal]
  );
  const getSnapshot = useCallback(() => (signal ? signal.peek() : fallback), [signal, fallback]);
  const getServerSnapshot = useCallback(() => fallback, [fallback]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

interface CachedDiff {
  patches: readonly GridPatch[];
  revision: number;
  snapshot: GridDiffSnapshot;
}

const diffCache = new WeakMap<Zengrid, CachedDiff>();

/** Reactively subscribes to all patch entries on `grid.signals.changes`. */
export function useGridChanges(grid: Zengrid | null | undefined): readonly GridPatch[] {
  useInitialGridRead(!grid);
  return useReadonlySignal(grid?.signals.changes, EMPTY_PATCHES);
}

/** Reactively subscribes to pending or accepted proposals on `grid.signals.proposals`. */
export function useGridProposals(grid: Zengrid | null | undefined): readonly GridPatch[] {
  useInitialGridRead(!grid);
  return useReadonlySignal(grid?.signals.proposals, EMPTY_PATCHES);
}

/** Reactively subscribes to errored patches on `grid.signals.errors`. */
export function useGridErrors(grid: Zengrid | null | undefined): readonly GridPatch[] {
  useInitialGridRead(!grid);
  return useReadonlySignal(grid?.signals.errors, EMPTY_PATCHES);
}

/**
 * Reactively subscribes to structured base/proposed diff state derived from
 * `grid.signals.changes` and `grid.signals.revision`. Cached per grid instance
 * via WeakMap for referentially stable external-store snapshots.
 */
export function useGridDiff(grid: Zengrid | null | undefined): GridDiffSnapshot {
  useInitialGridRead(!grid);
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!grid) return NOOP_UNSUBSCRIBE;
      const unsubChanges = subscribeSignal(grid.signals.changes, onStoreChange);
      const unsubRevision = subscribeSignal(grid.signals.revision, onStoreChange);
      return () => {
        unsubChanges();
        unsubRevision();
      };
    },
    [grid]
  );

  const getSnapshot = useCallback((): GridDiffSnapshot => {
    if (!grid) return EMPTY_DIFF_SNAPSHOT;
    const patches = grid.signals.changes.peek();
    const revision = grid.signals.revision.peek();
    const cached = diffCache.get(grid);
    if (cached && cached.patches === patches && cached.revision === revision) {
      return cached.snapshot;
    }
    const snapshot = buildGridDiffSnapshot(patches, revision);
    diffCache.set(grid, { patches, revision, snapshot });
    return snapshot;
  }, [grid]);

  const getServerSnapshot = useCallback(() => EMPTY_DIFF_SNAPSHOT, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
