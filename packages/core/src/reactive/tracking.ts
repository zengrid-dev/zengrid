import { signal as preactSignal, type Signal } from '@preact/signals-core';
import type { WrappedSignal, WrappedComputed } from './types';

export interface EvalFrame {
  phase: number;
  name: string;
}

export class TrackingScope {
  readonly signalRegistry = new Map<string, WrappedSignal>();
  readonly computedRegistry = new Map<string, WrappedComputed>();
  readonly ownershipMap = new Map<string, Set<string>>();

  private readonly evaluationStack: EvalFrame[] = [];
  private readonly placeholders = new Map<string, Signal<unknown>>();

  // --- Phase enforcement ---

  pushEvaluatingPhase(phase: number, name: string): void {
    this.evaluationStack.push({ phase, name });
  }

  popEvaluatingPhase(): void {
    this.evaluationStack.pop();
  }

  checkPhase(targetPhase: number): void {
    if (this.evaluationStack.length === 0) return;
    const current = this.evaluationStack[this.evaluationStack.length - 1];
    if (targetPhase > current.phase) {
      throw new Error(
        `Phase violation: "${current.name}" (phase ${current.phase}) cannot read signal at phase ${targetPhase}`
      );
    }
  }

  getCurrentEvalPhase(): EvalFrame | undefined {
    return this.evaluationStack.length > 0
      ? this.evaluationStack[this.evaluationStack.length - 1]
      : undefined;
  }

  // --- Phantom dependencies ---

  getOrCreatePlaceholder(key: string): Signal<unknown> {
    let ph = this.placeholders.get(key);
    if (!ph) {
      ph = preactSignal<unknown>(undefined);
      this.placeholders.set(key, ph);
    }
    return ph;
  }

  activatePhantom(key: string, realValue: unknown): void {
    const ph = this.placeholders.get(key);
    if (ph) {
      ph.value = realValue;
      this.placeholders.delete(key);
    }
  }

  hasPlaceholder(key: string): boolean {
    return this.placeholders.has(key);
  }

  // --- Ownership helpers ---

  registerOwnership(owner: string, name: string): void {
    let set = this.ownershipMap.get(owner);
    if (!set) {
      set = new Set();
      this.ownershipMap.set(owner, set);
    }
    set.add(name);
  }

  getOwnedNames(owner: string): Set<string> {
    return this.ownershipMap.get(owner) ?? new Set();
  }

  removeOwnership(owner: string): void {
    this.ownershipMap.delete(owner);
  }

  deleteSignal(name: string): void {
    this.signalRegistry.delete(name);
  }

  deleteComputed(name: string): void {
    this.computedRegistry.delete(name);
  }

  reset(): void {
    this.signalRegistry.clear();
    this.computedRegistry.clear();
    this.ownershipMap.clear();
    this.evaluationStack.length = 0;
    this.placeholders.clear();
  }
}

export function createTrackingScope(): TrackingScope {
  return new TrackingScope();
}

export const defaultTrackingScope = new TrackingScope();

// --- Legacy default-scope exports (standalone free-function API & tests) ---

export const signalRegistry = defaultTrackingScope.signalRegistry;
export const computedRegistry = defaultTrackingScope.computedRegistry;
export const ownershipMap = defaultTrackingScope.ownershipMap;

export function pushEvaluatingPhase(phase: number, name: string): void {
  defaultTrackingScope.pushEvaluatingPhase(phase, name);
}

export function popEvaluatingPhase(): void {
  defaultTrackingScope.popEvaluatingPhase();
}

export function checkPhase(targetPhase: number): void {
  defaultTrackingScope.checkPhase(targetPhase);
}

export function getCurrentEvalPhase(): EvalFrame | undefined {
  return defaultTrackingScope.getCurrentEvalPhase();
}

export function getOrCreatePlaceholder(key: string): Signal<unknown> {
  return defaultTrackingScope.getOrCreatePlaceholder(key);
}

export function activatePhantom(key: string, realValue: unknown): void {
  defaultTrackingScope.activatePhantom(key, realValue);
}

export function hasPlaceholder(key: string): boolean {
  return defaultTrackingScope.hasPlaceholder(key);
}

export function registerOwnership(owner: string, name: string): void {
  defaultTrackingScope.registerOwnership(owner, name);
}

export function getOwnedNames(owner: string): Set<string> {
  return defaultTrackingScope.getOwnedNames(owner);
}

export function removeOwnership(owner: string): void {
  defaultTrackingScope.removeOwnership(owner);
}

export function resetTracking(): void {
  defaultTrackingScope.reset();
}
