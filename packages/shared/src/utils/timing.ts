/**
 * @fileoverview Timing utilities for performance optimization
 * @module @zengrid/shared/utils/timing
 */

import type {
  DebounceOptions,
  DebouncedFunction,
  ThrottleOptions,
  ThrottledFunction,
} from './timing.interface';

export { createRAFBatchScheduler, delay, timeout } from './timing-async';

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number,
  options: DebounceOptions = {}
): DebouncedFunction<T> {
  const { leading = false, maxWait, trailing = true } = options;
  const clampedWait = Math.max(0, wait);
  const clampedMaxWait = maxWait !== undefined ? Math.max(0, maxWait) : undefined;
  const initialDelay =
    clampedMaxWait !== undefined ? Math.min(clampedWait, clampedMaxWait) : clampedWait;

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let lastCallTime: number | undefined;
  let lastInvokeTime = 0;
  let lastArgs: Parameters<T> | undefined;
  let lastThis: any;
  let result: ReturnType<T> | undefined;

  function clearTimer(): void {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
      timeoutId = undefined;
    }
  }

  function invokeFunc(time: number): ReturnType<T> {
    const args = lastArgs!;
    const thisArg = lastThis;
    lastArgs = undefined;
    lastThis = undefined;
    lastInvokeTime = time;
    result = func.apply(thisArg, args);
    return result as ReturnType<T>;
  }

  function shouldInvoke(time: number): boolean {
    const timeSinceLastCall = time - (lastCallTime ?? 0);
    const timeSinceLastInvoke = time - lastInvokeTime;
    return (
      lastCallTime === undefined ||
      timeSinceLastCall >= clampedWait ||
      timeSinceLastCall < 0 ||
      (clampedMaxWait !== undefined && timeSinceLastInvoke >= clampedMaxWait)
    );
  }

  function remainingWait(time: number): number {
    const timeSinceLastCall = time - (lastCallTime ?? 0);
    const timeSinceLastInvoke = time - lastInvokeTime;
    const timeWaiting = clampedWait - timeSinceLastCall;
    const rem =
      clampedMaxWait !== undefined
        ? Math.min(timeWaiting, clampedMaxWait - timeSinceLastInvoke)
        : timeWaiting;
    return Math.max(0, rem);
  }

  function leadingEdge(time: number): ReturnType<T> | undefined {
    lastInvokeTime = time;
    clearTimer();
    timeoutId = setTimeout(timerExpired, initialDelay);
    return leading ? invokeFunc(time) : result;
  }

  function trailingEdge(time: number): ReturnType<T> | undefined {
    clearTimer();
    if (trailing && lastArgs) {
      return invokeFunc(time);
    }
    lastArgs = undefined;
    lastThis = undefined;
    return result;
  }

  function timerExpired(): void {
    const time = Date.now();
    timeoutId = undefined;
    if (shouldInvoke(time)) {
      trailingEdge(time);
    } else {
      timeoutId = setTimeout(timerExpired, remainingWait(time));
    }
  }

  function cancel(): void {
    clearTimer();
    lastInvokeTime = 0;
    lastArgs = undefined;
    lastCallTime = undefined;
    lastThis = undefined;
  }

  function flush(): ReturnType<T> | undefined {
    if (timeoutId === undefined) {
      return result;
    }
    return trailingEdge(Date.now());
  }

  function pending(): boolean {
    return timeoutId !== undefined;
  }

  function debounced(this: any, ...args: Parameters<T>): void {
    const time = Date.now();
    const isInvoking = shouldInvoke(time);

    lastArgs = args;
    lastThis = this;
    lastCallTime = time;

    if (isInvoking) {
      if (timeoutId === undefined) {
        leadingEdge(lastCallTime);
      } else if (clampedMaxWait !== undefined) {
        clearTimer();
        timeoutId = setTimeout(timerExpired, initialDelay);
        invokeFunc(lastCallTime);
      }
    } else if (timeoutId === undefined) {
      timeoutId = setTimeout(timerExpired, remainingWait(lastCallTime));
    }
  }

  debounced.cancel = cancel;
  debounced.flush = flush;
  debounced.pending = pending;

  return debounced as DebouncedFunction<T>;
}

export function throttle<T extends (...args: any[]) => any>(
  func: T,
  wait: number,
  options: ThrottleOptions = {}
): ThrottledFunction<T> {
  const { leading = true, trailing = true } = options;
  return debounce(func, wait, {
    leading,
    trailing,
    maxWait: wait,
  }) as unknown as ThrottledFunction<T>;
}
