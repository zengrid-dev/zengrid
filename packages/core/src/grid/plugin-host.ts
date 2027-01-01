import { GridApiImpl } from './grid-api';
import type {
  GridStore,
  GridPlugin,
  GridApi,
  PluginDisposable,
  GridPluginSetupContext,
} from '../reactive/types';
import { recordPluginTiming, getPluginTimings as getDefaultPluginTimings } from '../reactive/debug';
import type { GridOptions } from '../types';

interface PluginEntry {
  plugin: GridPlugin;
  disposable?: PluginDisposable;
  namespaces: string[];
}

export class PluginHost {
  private plugins = new Map<string, PluginEntry>();
  private readonly setupContext: GridPluginSetupContext;

  constructor(
    private store: GridStore,
    private api: GridApi,
    setupContext?: GridPluginSetupContext
  ) {
    const options = setupContext?.options ?? ({} as GridOptions);
    this.setupContext = setupContext ?? {
      options,
      getOptions: () => options,
      getOptionsSnapshot: () => ({ ...options }),
      updateOptions: () => null,
      subscribeOptions: () => () => {},
    };
  }

  use(plugin: GridPlugin): void {
    if (this.plugins.has(plugin.name)) {
      throw new Error(`Plugin "${plugin.name}" already registered`);
    }

    if (plugin.dependencies) {
      for (const dep of plugin.dependencies) {
        if (!this.plugins.has(dep)) {
          throw new Error(`Plugin "${plugin.name}" requires "${dep}" but it is not registered`);
        }
      }
    }

    const entry: PluginEntry = { plugin, namespaces: [] };
    this.plugins.set(plugin.name, entry);

    const start = performance.now();
    const api = this.api;
    const setup = () => plugin.setup(this.store, api, this.setupContext);
    try {
      const disposable = api instanceof GridApiImpl
        ? api.captureRegistrations(entry.namespaces, setup) : setup();
      if (disposable) entry.disposable = disposable;
    } catch (error) {
      this.remove(plugin);
      throw error;
    }
    const duration = performance.now() - start;
    const storeDebug = (
      this.store as { debug?: { recordPluginTiming(name: string, duration: number): void } }
    ).debug;
    if (storeDebug) {
      storeDebug.recordPluginTiming(plugin.name, duration);
    } else {
      recordPluginTiming(plugin.name, duration);
    }

  }

  /** Release an exact plugin instance after its dependents have been detached. */
  remove(plugin: GridPlugin): void {
    const entry = this.plugins.get(plugin.name);
    if (!entry || entry.plugin !== plugin) return;
    for (const other of this.plugins.values()) {
      if (other.plugin.dependencies?.includes(plugin.name)) {
        throw new Error('Cannot remove ' + plugin.name + ' while required by ' + other.plugin.name);
      }
    }
    try {
      this.release(entry);
    } finally {
      this.store.disposePlugin(plugin.name);
      if (this.api instanceof GridApiImpl) {
        for (const name of entry.namespaces) this.api.unregister(name);
      }
      this.plugins.delete(plugin.name);
    }
  }

  private release(entry: PluginEntry): void {
    const errors: unknown[] = [];
    for (const cleanup of [...(entry.disposable?.teardown ?? []), () => entry.plugin.dispose?.()]) {
      try {
        cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw errors[0];
  }

  destroy(): void {
    // Run plugin teardowns first (they may read store signals)
    const entries = Array.from(this.plugins.values()).sort(
      (a, b) => b.plugin.phase - a.plugin.phase
    );

    for (const entry of entries) {
      try {
        this.release(entry);
      } catch {
        // continue destroying other plugins
      }
    }

    // Dispose store signals/effects/actions after teardowns complete
    this.store.disposeAll();

    this.plugins.clear();
  }

  has(name: string): boolean {
    return this.plugins.has(name);
  }

  getPluginNames(): string[] {
    return Array.from(this.plugins.keys());
  }

  getPluginsByPhase(): { name: string; phase: number }[] {
    return Array.from(this.plugins.values())
      .map((e) => ({ name: e.plugin.name, phase: e.plugin.phase }))
      .sort((a, b) => a.phase - b.phase);
  }

  getPluginTimings(): Map<string, number> {
    const storeDebug = (this.store as { debug?: { getPluginTimings(): Map<string, number> } })
      .debug;
    return storeDebug ? storeDebug.getPluginTimings() : getDefaultPluginTimings();
  }
}
