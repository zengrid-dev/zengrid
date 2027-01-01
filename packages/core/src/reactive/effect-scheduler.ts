import { signal as preactSignal, effect as preactEffect } from '@preact/signals-core';
import type { EffectDispose } from './types';
import { defaultTrackingScope, type TrackingScope } from './tracking';
import { defaultDebugScope, type DebugScope } from './debug';

interface PendingEntry {
  name: string;
  phase: number;
  id: number;
  execute: () => void;
}

type ScheduledHandle =
  | { type: 'raf'; id: number }
  | { type: 'timeout'; id: ReturnType<typeof setTimeout> };

// Only schedulers with currently pending effects live in this set.
// Idle and disposed stores hold zero global references (SSR-safe).
const activeSchedulers = new Set<EffectScheduler>();

export class EffectScheduler {
  private readonly pendingEffects = new Map<number, PendingEntry>();
  private nextEffectId = 0;
  private scheduledHandle: ScheduledHandle | null = null;
  private isFlushing = false;
  private disposed = false;

  constructor(
    private readonly tracking: TrackingScope = defaultTrackingScope,
    private readonly debug: DebugScope = defaultDebugScope
  ) {}

  hasPending(): boolean {
    return this.pendingEffects.size > 0;
  }

  private cancelScheduled(): void {
    const handle = this.scheduledHandle;
    if (!handle) return;
    this.scheduledHandle = null;
    if (handle.type === 'raf' && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(handle.id);
    } else if (handle.type === 'timeout') {
      clearTimeout(handle.id);
    }
  }

  private scheduleFlush(): void {
    if (this.disposed || this.scheduledHandle || this.isFlushing) return;
    activeSchedulers.add(this);
    this.scheduledHandle =
      typeof requestAnimationFrame === 'function'
        ? { type: 'raf', id: requestAnimationFrame(() => this.flush()) }
        : { type: 'timeout', id: setTimeout(() => this.flush(), 0) };
  }

  flush(): void {
    this.cancelScheduled();
    if (this.disposed) {
      this.pendingEffects.clear();
      activeSchedulers.delete(this);
      return;
    }

    this.isFlushing = true;
    try {
      const sorted = [...this.pendingEffects.entries()].sort((a, b) => {
        const phaseDiff = a[1].phase - b[1].phase;
        return phaseDiff !== 0 ? phaseDiff : a[1].id - b[1].id;
      });
      this.pendingEffects.clear();
      activeSchedulers.delete(this);

      for (const [, entry] of sorted) {
        if (this.disposed) break;
        try {
          entry.execute();
        } catch (err) {
          console.error(`Effect "${entry.name}" threw:`, err);
        }
      }
    } finally {
      this.isFlushing = false;
      if (!this.disposed && this.pendingEffects.size > 0) {
        this.scheduleFlush();
      }
    }
  }

  createEffect(
    name: string,
    fn: () => void | (() => void),
    _owner = 'core',
    phase = 0
  ): EffectDispose {
    const id = this.nextEffectId++;
    let cleanup: (() => void) | undefined;
    let disposed = false;
    let shouldExecute = true; // true → run fn; false → schedule rAF
    const trigger = preactSignal(0);

    const disposePreact = preactEffect(() => {
      void trigger.value;

      if (disposed || this.disposed) return;

      if (shouldExecute) {
        shouldExecute = false;
        if (cleanup) {
          cleanup();
          cleanup = undefined;
        }
        this.tracking.pushEvaluatingPhase(phase, name);
        try {
          this.debug.recordEffectRun(name);
          const result = fn();
          if (typeof result === 'function') {
            cleanup = result as () => void;
          }
        } finally {
          this.tracking.popEvaluatingPhase();
        }
        return;
      }

      this.pendingEffects.set(id, {
        name,
        phase,
        id,
        execute: () => {
          if (disposed || this.disposed) return;
          shouldExecute = true;
          trigger.value = trigger.peek() + 1;
        },
      });
      this.scheduleFlush();
    });

    return () => {
      disposed = true;
      disposePreact();
      this.pendingEffects.delete(id);
      if (this.pendingEffects.size === 0 && !this.isFlushing) {
        this.cancelScheduled();
        activeSchedulers.delete(this);
      }
      if (cleanup) {
        cleanup();
        cleanup = undefined;
      }
    };
  }

  reset(): void {
    this.cancelScheduled();
    this.pendingEffects.clear();
    activeSchedulers.delete(this);
    this.nextEffectId = 0;
    this.isFlushing = false;
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    this.cancelScheduled();
    this.pendingEffects.clear();
    activeSchedulers.delete(this);
    this.isFlushing = false;
  }
}

export function createEffectScheduler(
  tracking: TrackingScope = defaultTrackingScope,
  debug: DebugScope = defaultDebugScope
): EffectScheduler {
  return new EffectScheduler(tracking, debug);
}

export const defaultScheduler = new EffectScheduler(defaultTrackingScope, defaultDebugScope);
export interface EffectScope {
  scheduler?: EffectScheduler;
}
export function createEffect(
  name: string,
  fn: () => void | (() => void),
  owner = 'core',
  phase = 0,
  scope?: EffectScope
): EffectDispose {
  return (scope?.scheduler ?? defaultScheduler).createEffect(name, fn, owner, phase);
}
/** Manually flush all pending effects across active schedulers (for tests). */
export function flushEffects(): void {
  for (const scheduler of [...activeSchedulers]) {
    if (scheduler.hasPending()) scheduler.flush();
  }
}
/** Reset default standalone scheduler state (for tests). Does not touch live stores. */
export const resetScheduler = (): void => defaultScheduler.reset();
