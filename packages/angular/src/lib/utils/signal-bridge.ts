import { DestroyRef, inject, signal, type Signal, type WritableSignal } from '@angular/core';
import type { GridStore } from '@zengrid/core';

export interface SignalBridgeOptions {
  /** Optional explicit DestroyRef when called outside an injection context. */
  destroyRef?: DestroyRef;
  /** Optional store effect phase. Defaults to 0 (safe because reads are unphased). */
  phase?: number;
  /** Optional custom owner prefix for diagnostics. */
  owner?: string;
}

let nextBridgeId = 0;

/**
 * Bridges a ZenGrid reactive store key to a read-only Angular signal.
 *
 * - Phase-safe: uses `store.getUnphased(key)` so reading any store key never throws
 *   a phase-order violation.
 * - Duplicate-key safe: allocates a unique effect name & owner per registration so
 *   multiple callers may bridge the same key on the same store.
 * - Leak-free: disposes the store effect automatically when `DestroyRef` fires.
 */
export function bridgeStoreSignal<T>(
  store: GridStore,
  key: string,
  options: SignalBridgeOptions = {},
): Signal<T> {
  const id = ++nextBridgeId;
  const ownerPrefix = options.owner ?? 'angular-bridge';
  const owner = `${ownerPrefix}:${key}:${id}`;
  const effectName = `${owner}:effect`;
  const phase = options.phase ?? 0;

  const initial = readUnphased<T>(store, key);
  const angularSignal: WritableSignal<T> = signal(initial);

  store.effect(
    effectName,
    () => {
      angularSignal.set(readUnphased<T>(store, key));
    },
    owner,
    phase,
  );

  const destroyRef = options.destroyRef ?? resolveDestroyRef();
  if (destroyRef) {
    destroyRef.onDestroy(() => {
      store.disposePlugin(owner);
    });
  }

  return angularSignal.asReadonly();
}

function readUnphased<T>(store: GridStore, key: string): T {
  return (typeof store.getUnphased === 'function' ? store.getUnphased(key) : store.get(key)) as T;
}

function resolveDestroyRef(): DestroyRef | null {
  try {
    return inject(DestroyRef, { optional: true });
  } catch {
    return null;
  }
}
