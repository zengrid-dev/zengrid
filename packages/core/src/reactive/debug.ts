import { RingBuffer } from '@zengrid/shared';
import type { DebugEvent } from './types';
import { defaultTrackingScope, type TrackingScope } from './tracking';

export const IS_DEV =
  typeof globalThis !== 'undefined' &&
  typeof (globalThis as { process?: { env?: Record<string, string | undefined> } }).process !==
    'undefined' &&
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
    'NODE_ENV'
  ] !== 'production';

const EVENT_LOG_CAPACITY = 1000;

export class DebugScope {
  private readonly eventLog = new RingBuffer<DebugEvent>(EVENT_LOG_CAPACITY);
  private traceCounter = 0;
  private currentTraceId = 0;
  private currentParentAction: string | undefined;
  private readonly pluginTimings = new Map<string, number>();

  constructor(private readonly tracking?: TrackingScope) {}

  nextTraceId(): number {
    return ++this.traceCounter;
  }

  setCurrentTraceId(id: number): void {
    this.currentTraceId = id;
  }

  getCurrentTraceId(): number {
    return this.currentTraceId;
  }

  clearCurrentTraceId(): void {
    this.currentTraceId = 0;
  }

  recordSignalWrite(name: string, oldValue: unknown, newValue: unknown): void {
    if (!IS_DEV) return;
    this.eventLog.push({
      traceId: this.currentTraceId,
      timestamp: Date.now(),
      type: 'signal-write',
      name,
      oldValue,
      newValue,
    });
  }

  recordComputedRun(name: string, value: unknown, trigger?: string): void {
    if (!IS_DEV) return;
    this.eventLog.push({
      traceId: this.currentTraceId,
      timestamp: Date.now(),
      type: 'computed-run',
      name,
      newValue: value,
      trigger,
    });
  }

  recordEffectRun(name: string): void {
    if (!IS_DEV) return;
    this.eventLog.push({
      traceId: this.currentTraceId,
      timestamp: Date.now(),
      type: 'effect-run',
      name,
    });
  }

  setCurrentParentAction(name: string | undefined): void {
    this.currentParentAction = name;
  }

  getCurrentParentAction(): string | undefined {
    return this.currentParentAction;
  }

  recordActionExec(name: string, args: unknown[]): void {
    if (!IS_DEV) return;
    this.eventLog.push({
      traceId: this.currentTraceId,
      timestamp: Date.now(),
      type: 'action-exec',
      name,
      newValue: args,
      parentAction: this.currentParentAction,
    });
  }

  getEventLog(): DebugEvent[] {
    return this.eventLog.toArray();
  }

  getEventsByTrace(traceId: number): DebugEvent[] {
    return this.eventLog.toArray().filter((e) => e.traceId === traceId);
  }

  clearEventLog(): void {
    this.eventLog.clear();
  }

  debugGraph(tracking?: TrackingScope): Record<string, string[]> {
    const scope = tracking ?? this.tracking;
    const graph: Record<string, string[]> = {};
    if (!scope) return graph;

    for (const [name] of scope.signalRegistry) {
      graph[name] = [];
    }

    for (const [name] of scope.computedRegistry) {
      if (!graph[name]) {
        graph[name] = [];
      }
    }

    return graph;
  }

  recordPluginTiming(name: string, duration: number): void {
    this.pluginTimings.set(name, duration);
  }

  getPluginTimings(): Map<string, number> {
    return new Map(this.pluginTimings);
  }

  reset(): void {
    this.eventLog.clear();
    this.traceCounter = 0;
    this.currentTraceId = 0;
    this.currentParentAction = undefined;
    this.pluginTimings.clear();
  }
}

export function createDebugScope(tracking?: TrackingScope): DebugScope {
  return new DebugScope(tracking);
}

export const defaultDebugScope = new DebugScope(defaultTrackingScope);

// --- Legacy default-scope exports ---
export const nextTraceId = () => defaultDebugScope.nextTraceId();
export const setCurrentTraceId = (id: number) => defaultDebugScope.setCurrentTraceId(id);
export const getCurrentTraceId = () => defaultDebugScope.getCurrentTraceId();
export const clearCurrentTraceId = () => defaultDebugScope.clearCurrentTraceId();
export const recordSignalWrite = (name: string, oldValue: unknown, newValue: unknown) =>
  defaultDebugScope.recordSignalWrite(name, oldValue, newValue);
export const recordComputedRun = (name: string, value: unknown, trigger?: string) =>
  defaultDebugScope.recordComputedRun(name, value, trigger);
export const recordEffectRun = (name: string) => defaultDebugScope.recordEffectRun(name);
export const setCurrentParentAction = (name: string | undefined) =>
  defaultDebugScope.setCurrentParentAction(name);
export const getCurrentParentAction = () => defaultDebugScope.getCurrentParentAction();
export const recordActionExec = (name: string, args: unknown[]) =>
  defaultDebugScope.recordActionExec(name, args);
export const getEventLog = () => defaultDebugScope.getEventLog();
export const getEventsByTrace = (traceId: number) => defaultDebugScope.getEventsByTrace(traceId);
export const clearEventLog = () => defaultDebugScope.clearEventLog();
export const debugGraph = (tracking?: TrackingScope) => defaultDebugScope.debugGraph(tracking);
export const recordPluginTiming = (name: string, duration: number) =>
  defaultDebugScope.recordPluginTiming(name, duration);
export const getPluginTimings = () => defaultDebugScope.getPluginTimings();
export const resetDebug = () => defaultDebugScope.reset();
