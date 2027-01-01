import {
  signal as preactSignal,
  computed as preactComputed,
  batch as preactBatch,
  untracked,
} from '@preact/signals-core';
import type { WrappedSignal, WrappedComputed, SignalMetadata } from './types';
import { defaultTrackingScope, type TrackingScope } from './tracking';
import { defaultDebugScope, type DebugScope } from './debug';

export { untracked };

export interface SignalScope {
  tracking?: TrackingScope;
  debug?: DebugScope;
}

export function createSignal<T>(
  name: string,
  initial: T,
  owner = 'core',
  phase = 0,
  scope?: SignalScope
): WrappedSignal<T> {
  const tracking = scope?.tracking ?? defaultTrackingScope;
  const debug = scope?.debug ?? defaultDebugScope;
  const raw = preactSignal<T>(initial);

  const metadata: SignalMetadata = {
    name,
    owner,
    phase,
    createdAt: Date.now(),
  };

  const wrapped: WrappedSignal<T> = {
    get value(): T {
      return raw.value;
    },
    set value(v: T) {
      const old = raw.peek();
      raw.value = v;
      debug.recordSignalWrite(name, old, v);
    },
    peek(): T {
      return raw.peek();
    },
    metadata,
    __signal: raw,
  };

  tracking.signalRegistry.set(name, wrapped as WrappedSignal);
  tracking.registerOwnership(owner, name);

  return wrapped;
}

export function createComputed<T>(
  name: string,
  fn: () => T,
  owner = 'core',
  phase = 0,
  scope?: SignalScope
): WrappedComputed<T> {
  const tracking = scope?.tracking ?? defaultTrackingScope;
  const debug = scope?.debug ?? defaultDebugScope;

  const wrappedFn = () => {
    tracking.pushEvaluatingPhase(phase, name);
    try {
      const result = fn();
      debug.recordComputedRun(name, result);
      return result;
    } finally {
      tracking.popEvaluatingPhase();
    }
  };

  const raw = preactComputed<T>(wrappedFn);

  const metadata: SignalMetadata = {
    name,
    owner,
    phase,
    createdAt: Date.now(),
  };

  const wrapped: WrappedComputed<T> = {
    get value(): T {
      return raw.value;
    },
    metadata,
    __computed: raw,
  };

  tracking.computedRegistry.set(name, wrapped as WrappedComputed);
  tracking.registerOwnership(owner, name);

  return wrapped;
}

export function gridBatch(fn: () => void, debug: DebugScope = defaultDebugScope): void {
  const id = debug.nextTraceId();
  debug.setCurrentTraceId(id);
  try {
    preactBatch(fn);
  } finally {
    debug.clearCurrentTraceId();
  }
}
