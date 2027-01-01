import type { GridOptions, GridState } from '../types';
import type { EventEmitter } from '../events/event-emitter';
import type { GridEvents } from '../events/grid-events';
import type { GridEngineEvents } from '../events/engine-events';
import type { GridStoreImpl } from '../reactive/store';
import type { GridApiImpl } from './grid-api';
import type { PluginHost } from './plugin-host';
import type { PipelineRegistry } from '../reactive/pipeline';
import type { GridOptionsManager } from './options-manager';
import type { GridEngineBridge } from './engine-bridge.types';

/**
 * GridContext used by the plugin-based Grid class.
 * Only contains plugin infrastructure and essential state.
 */
export interface SlimGridContext {
  container: HTMLElement;
  options: GridOptions;
  optionsManager: GridOptionsManager;
  state: GridState;
  events: EventEmitter<GridEvents>;
  dataEvents?: EventEmitter<GridEngineEvents>;
  engineBridge?: GridEngineBridge;
  store: GridStoreImpl;
  gridApi: GridApiImpl;
  pluginHost: PluginHost;
  pipelineRegistry: PipelineRegistry;
  isDestroyed: boolean;
  /** Internal cleanup hooks registered by grid-setup. */
  _cleanup?: Array<() => void>;
}
