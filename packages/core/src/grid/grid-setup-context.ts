import type { GridOptions, GridState } from '../types';
import { EventEmitter } from '../events/event-emitter';
import type { GridEvents } from '../events/grid-events';
import { GridStoreImpl } from '../reactive/store';
import { PipelineRegistry } from '../reactive/pipeline';
import { GridApiImpl } from './grid-api';
import { PluginHost } from './plugin-host';
import type { SlimGridContext } from './grid-context';
import { GridOptionsManager } from './options-manager';
import { resolveQueryExecutionMode } from './query-mode';
import { createGridEngineBridge } from './engine-bridge';

/** Build the initial SlimGridContext, pipeline phases, and engine bridge. */
export function createSlimContext(container: HTMLElement, options: GridOptions): SlimGridContext {
  if (!container) throw new Error('Container element is required');
  container.classList.add('zg-grid');

  const normalizedOptions: GridOptions = { ...options };
  if (!normalizedOptions.rowCount || normalizedOptions.rowCount <= 0)
    normalizedOptions.rowCount = 0;
  if (!normalizedOptions.colCount || normalizedOptions.colCount <= 0)
    normalizedOptions.colCount = normalizedOptions.columns?.length ?? 0;

  const events = new EventEmitter<GridEvents>();
  const state: GridState = {
    data: [],
    selection: [],
    activeCell: null,
    scrollPosition: { top: 0, left: 0 },
    editingCell: null,
  };

  const store = new GridStoreImpl();
  const gridApi = new GridApiImpl(store, events);
  const optionsManager = new GridOptionsManager(normalizedOptions);
  const pluginHost = new PluginHost(store, gridApi, optionsManager.createPluginSetupContext());
  const pipelineRegistry = new PipelineRegistry();
  pipelineRegistry.registerPhase('sort', 10, 'pipeline.sort');
  pipelineRegistry.registerPhase('filter', 20, 'pipeline.filter');
  if (
    normalizedOptions.pagination?.enabled &&
    resolveQueryExecutionMode(normalizedOptions.dataMode) !== 'backend'
  ) {
    pipelineRegistry.registerPhase('pagination', 30, 'pipeline.pagination');
  }

  gridApi.register('options', {
    get: () => optionsManager.getOptions(),
    getSnapshot: () => optionsManager.getOptionsSnapshot(),
    subscribe: (listener: (change: any) => void) => optionsManager.subscribe(listener),
  });

  const ctx: SlimGridContext = {
    container,
    options: normalizedOptions,
    optionsManager,
    state,
    events,
    store,
    gridApi,
    pluginHost,
    pipelineRegistry,
    isDestroyed: false,
    _cleanup: [],
  };

  const engineBridge = createGridEngineBridge({
    options: normalizedOptions,
    store,
    isDestroyed: () => ctx.isDestroyed,
  });
  ctx.engineBridge = engineBridge;
  ctx.dataEvents = engineBridge.dataEvents;
  ctx._cleanup?.push(
    engineBridge.dataEvents.on('data:replace', ({ source, rowCount, colCount }) => {
      if (source === 'setData' || source === 'infiniteScroll')
        events.emit('data:load', { rowCount, colCount });
    })
  );

  return ctx;
}
