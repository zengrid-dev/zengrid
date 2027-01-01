/**
 * @fileoverview Async & animation-frame timing utilities
 * @module @zengrid/shared/utils/timing-async
 */

import type { RAFBatchScheduler } from './timing.interface';

interface FrameGlobal {
  requestAnimationFrame?: (cb: () => void) => number;
  cancelAnimationFrame?: (id: number) => void;
}

function scheduleFrame(cb: () => void): { id: number; usedRaf: boolean } {
  const g = globalThis as unknown as FrameGlobal;
  if (typeof g.requestAnimationFrame === 'function') {
    return { id: g.requestAnimationFrame(cb), usedRaf: true };
  }
  return { id: setTimeout(cb, 16) as unknown as number, usedRaf: false };
}

function cancelFrame(handle: { id: number; usedRaf: boolean }): void {
  const g = globalThis as unknown as FrameGlobal;
  if (handle.usedRaf && typeof g.cancelAnimationFrame === 'function') {
    g.cancelAnimationFrame(handle.id);
    return;
  }
  clearTimeout(handle.id);
}

export function createRAFBatchScheduler(): RAFBatchScheduler {
  let pending: { id: number; usedRaf: boolean } | null = null;
  const callbacks = new Set<() => void>();

  function executeBatch(): void {
    pending = null;
    const toExecute = Array.from(callbacks);
    callbacks.clear();
    for (const callback of toExecute) {
      try {
        callback();
      } catch (error) {
        console.error('RAF batch callback error:', error);
      }
    }
  }

  function schedule(callback: () => void): () => void {
    callbacks.add(callback);
    if (pending === null) {
      pending = scheduleFrame(executeBatch);
    }
    return () => {
      callbacks.delete(callback);
      if (callbacks.size === 0 && pending !== null) {
        cancelFrame(pending);
        pending = null;
      }
    };
  }

  function cancelAll(): void {
    if (pending !== null) {
      cancelFrame(pending);
      pending = null;
    }
    callbacks.clear();
  }

  function getPendingCount(): number {
    return callbacks.size;
  }

  return { schedule, cancelAll, getPendingCount };
}

/** Delays execution for `ms` milliseconds; cleans up timer if `signal` aborts. */
export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason ?? new Error('Aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Rejects after `ms` milliseconds; pass `signal` to cancel and avoid leaked timers. */
export function timeout(ms: number, message = 'Timeout', signal?: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason ?? new Error('Aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(message));
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
