import { Injector, runInInjectionContext } from '@angular/core';
import type {
  GridApiInterface,
  GridPlugin,
  GridPluginSetupContext,
  GridStore,
  PluginDisposable,
} from '@zengrid/core';

export class AngularPluginWrapper implements GridPlugin {
  readonly name: string;
  readonly phase: number;
  readonly dependencies?: string[];

  private readonly plugin: GridPlugin;
  private disposed = false;

  constructor(
    private readonly injector: Injector,
    pluginFactory: (injector: Injector) => GridPlugin,
  ) {
    this.plugin = runInInjectionContext(this.injector, () => pluginFactory(this.injector));
    this.name = this.plugin.name;
    this.phase = this.plugin.phase;
    this.dependencies = this.plugin.dependencies;
  }

  setup(
    store: GridStore,
    api: GridApiInterface,
    context: GridPluginSetupContext,
  ): PluginDisposable | void {
    return this.plugin.setup(store, api, context);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.plugin.dispose?.();
  }
}

export function createAngularPlugin(
  injector: Injector,
  factory: (injector: Injector) => GridPlugin,
): GridPlugin {
  return new AngularPluginWrapper(injector, factory);
}
