import type {
  WrappedSignal,
  WrappedComputed,
  ActionHandler,
  ActionRegistration,
  EffectDispose,
  AsyncComputedOptions,
  GridStore as IGridStore,
} from './types';
import { createSignal, createComputed } from './signal';
import { EffectScheduler } from './effect-scheduler';
import { createAsyncComputed } from './async-computed';
import { TrackingScope } from './tracking';
import { DebugScope, IS_DEV } from './debug';

export class GridStoreImpl implements IGridStore {
  readonly tracking = new TrackingScope();
  readonly debug = new DebugScope(this.tracking);
  readonly scheduler = new EffectScheduler(this.tracking, this.debug);
  private readonly scope = {
    tracking: this.tracking,
    debug: this.debug,
    scheduler: this.scheduler,
  };

  private signals = new Map<string, WrappedSignal>();
  private computeds = new Map<string, WrappedComputed>();
  private effects = new Map<string, EffectDispose>();
  private actions = new Map<string, ActionRegistration>();
  private disposables = new Map<string, Array<() => void>>();
  private asyncComputeds = new Map<string, { dispose: () => void; owner: string }>();
  private executingActions = new Set<string>();

  extend(key: string, initial: unknown, owner: string, phase = 0): void {
    if (this.signals.has(key) || this.computeds.has(key)) {
      throw new Error(`Store key "${key}" already exists`);
    }

    const wrapped = createSignal(key, initial, owner, phase, this.scope);
    this.signals.set(key, wrapped);

    // Activate phantom deps — any computed that previously read this
    // key got a placeholder; write the real value to trigger recompute.
    this.tracking.activatePhantom(key, initial);
  }

  computed(key: string, fn: () => unknown, owner: string, phase = 0): void {
    if (this.signals.has(key) || this.computeds.has(key)) {
      throw new Error(`Store key "${key}" already exists`);
    }

    const wrapped = createComputed(key, fn, owner, phase, this.scope);
    this.computeds.set(key, wrapped);

    // If something read this key before it existed, it subscribed to a phantom
    // placeholder. Activate it so those dependents re-run and re-subscribe to
    // the real computed — otherwise effects that read a computed key early
    // (e.g. the rendering sync effect reading rows.viewIndices before
    // setupCoreComputeds) stay bound to a dead placeholder and never fire.
    if (this.tracking.hasPlaceholder(key)) {
      this.tracking.activatePhantom(key, wrapped.value);
    }
  }

  effect(name: string, fn: () => void | (() => void), owner: string, phase = 0): void {
    if (this.effects.has(name)) {
      throw new Error(`Effect "${name}" already registered`);
    }

    const dispose = this.scheduler.createEffect(name, fn, owner, phase);
    this.effects.set(name, dispose);
    this.tracking.registerOwnership(owner, name);
  }

  asyncComputed(
    key: string,
    fn: () => () => Promise<unknown>,
    owner: string,
    phase = 0,
    options?: AsyncComputedOptions
  ): void {
    if (this.signals.has(key) || this.computeds.has(key)) {
      throw new Error(`Store key "${key}" already exists`);
    }

    const { valueSignal, metaSignal, dispose } = createAsyncComputed(
      key,
      fn,
      owner,
      phase,
      options,
      this.scope
    );

    this.signals.set(key, valueSignal);
    this.signals.set(`${key}.__async`, metaSignal);
    this.asyncComputeds.set(key, { dispose, owner });
  }

  get(key: string): unknown {
    // Check signals first
    const sig = this.signals.get(key);
    if (sig) {
      this.tracking.checkPhase(sig.metadata.phase);
      return sig.value;
    }

    // Check computeds
    const comp = this.computeds.get(key);
    if (comp) {
      this.tracking.checkPhase(comp.metadata.phase);
      return comp.value;
    }

    // Phantom dep: key doesn't exist yet.
    // Return placeholder's value (undefined), which establishes
    // a preact dependency that will fire when extend() is called.
    const placeholder = this.tracking.getOrCreatePlaceholder(key);
    return placeholder.value;
  }

  set(key: string, value: unknown): void {
    const sig = this.signals.get(key);
    if (!sig) {
      throw new Error(`Store key "${key}" does not exist. Use extend() to create it first.`);
    }
    sig.value = value;
  }

  getUnphased(key: string): unknown {
    const sig = this.signals.get(key);
    if (sig) return sig.value;

    const comp = this.computeds.get(key);
    if (comp) return comp.value;

    const placeholder = this.tracking.getOrCreatePlaceholder(key);
    return placeholder.value;
  }

  getRow(dataIndex: number): unknown {
    const rows = this.get('rows.raw') as unknown[];
    return rows?.[dataIndex];
  }

  action(name: string, handler: ActionHandler, owner: string, meta?: { invalidates?: string[] }): void {
    if (this.actions.has(name)) {
      throw new Error(`Action "${name}" already registered`);
    }
    this.actions.set(name, { handler, owner, invalidates: meta?.invalidates });
    this.tracking.registerOwnership(owner, name);
  }

  hasAction(name: string): boolean {
    return this.actions.has(name);
  }

  exec(name: string, ...args: unknown[]): void | { undo: () => void } {
    const reg = this.actions.get(name);
    if (!reg) {
      throw new Error(`Action "${name}" not found`);
    }

    if (this.executingActions.has(name)) {
      throw new Error(`Re-entrant action "${name}" — already executing`);
    }

    // Track parent-child action chain for dev-mode tracing
    const previousParent = this.debug.getCurrentParentAction();
    // The parent is whichever action is currently executing (if any)
    const executing = Array.from(this.executingActions);
    const parentAction = executing.length > 0
      ? executing[executing.length - 1]
      : undefined;
    this.debug.setCurrentParentAction(parentAction);

    this.executingActions.add(name);
    try {
      this.debug.recordActionExec(name, args);

      // Dev-mode: warn if this action was invalidated by a parent
      if (IS_DEV && reg.invalidates) {
        for (const invalidated of reg.invalidates) {
          if (IS_DEV) {
            console.debug(`[store] Action "${name}" invalidates "${invalidated}"`);
          }
        }
      }

      return reg.handler(...args);
    } finally {
      this.executingActions.delete(name);
      this.debug.setCurrentParentAction(previousParent);
    }
  }

  addDisposable(owner: string, dispose: () => void): void {
    let list = this.disposables.get(owner);
    if (!list) {
      list = [];
      this.disposables.set(owner, list);
    }
    list.push(dispose);
  }

  disposePlugin(owner: string): void {
    // Dispose async computeds owned by this plugin
    for (const [key, entry] of this.asyncComputeds) {
      if (entry.owner === owner) {
        entry.dispose();
        this.asyncComputeds.delete(key);
      }
    }

    // Dispose effects owned by this plugin
    const owned = this.tracking.getOwnedNames(owner);
    for (const name of owned) {
      const effectDispose = this.effects.get(name);
      if (effectDispose) {
        effectDispose();
        this.effects.delete(name);
      }
      this.signals.delete(name);
      this.computeds.delete(name);
      this.tracking.deleteSignal(name);
      this.tracking.deleteComputed(name);
      this.actions.delete(name);
    }

    // Dispose arbitrary disposables
    const list = this.disposables.get(owner);
    if (list) {
      for (const dispose of list) {
        dispose();
      }
      this.disposables.delete(owner);
    }

    this.tracking.removeOwnership(owner);
  }

  disposeAll(): void {
    // Dispose all async computeds
    for (const entry of this.asyncComputeds.values()) {
      entry.dispose();
    }
    this.asyncComputeds.clear();

    // Dispose all effects
    for (const dispose of this.effects.values()) {
      dispose();
    }
    this.effects.clear();

    // Dispose all disposables
    for (const list of this.disposables.values()) {
      for (const dispose of list) {
        dispose();
      }
    }
    this.disposables.clear();

    this.signals.clear();
    this.computeds.clear();
    this.actions.clear();
    this.executingActions.clear();

    this.scheduler.dispose();
    this.tracking.reset();
    this.debug.reset();
  }

  flushEffects(): void {
    this.scheduler.flush();
  }

  debugGraph(): Record<string, string[]> {
    return this.debug.debugGraph(this.tracking);
  }
}
