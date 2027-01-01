import { registerViewFocus } from './view-focus';
import { createCorePlugin } from '../plugins/core-plugin';
import { createSortPlugin } from '../plugins/sort-plugin';
import { createFilterPlugin } from '../plugins/filter-plugin';
import { createScrollPlugin } from '../plugins/scroll';
import { createViewportPlugin } from '../plugins/viewport';
import { createResizePlugin } from '../plugins/resize';
import { createSelectionPlugin } from '../plugins/selection';
import { createEditingPlugin } from '../plugins/editing';
import { createKeyboardPlugin } from '../plugins/keyboard';
import { createClipboardPlugin } from '../plugins/clipboard';
import { createUndoRedoPlugin } from '../plugins/undo-redo';
import { createDomPlugin } from '../plugins/dom';
import { createRenderingPlugin } from '../plugins/rendering';
import { createDataPlugin } from '../plugins/data-plugin';
import { createHeaderPlugin } from '../plugins/header';
import { createPaginationPlugin } from '../plugins/pagination';
import { createColumnPlugin } from '../plugins/column';
import { createLifecyclePlugin } from '../plugins/lifecycle';
import type { SlimGridContext } from './grid-context';
import { resolveQueryExecutionMode } from './query-mode';
import { installOptionalPlugins } from './grid-setup-extras';
export { createSlimContext } from './grid-setup-context';

export function installAllPlugins(ctx: SlimGridContext): void {
  const { options, events, pluginHost, store } = ctx;

  // Phase 0: Core
  pluginHost.use(createCorePlugin());

  // Phase 5: DOM
  pluginHost.use(createDomPlugin({ container: ctx.container, options }));

  // Phase 10: Sort
  pluginHost.use(
    createSortPlugin({
      enableMultiSort: true,
      columns: options.columns,
      usePipeline: resolveQueryExecutionMode(options.dataMode) !== 'backend',
    })
  );

  // Phase 20: Filter
  pluginHost.use(
    createFilterPlugin({
      colCount: options.colCount,
      columns: options.columns,
      usePipeline: resolveQueryExecutionMode(options.dataMode) !== 'backend',
    })
  );

  // Phase 30: Rendering
  let columnModel: any = null;
  let selectionChecker: ((row: number, col: number) => boolean) | null = null;
  let dataAccessor: any = ctx.engineBridge?.accessor ?? null;

  pluginHost.use(
    createRenderingPlugin({
      options,
      state: ctx.state,
      events,
      getDataAccessor: () => dataAccessor,
      getColumnModel: () => columnModel,
      getSelectionChecker: () => selectionChecker,
    })
  );

  // Phase 35: Data
  pluginHost.use(
    createDataPlugin({
      options,
      state: ctx.state,
      container: ctx.container,
      events,
      engineBridge: ctx.engineBridge,
      setDataAccessor: (da) => {
        dataAccessor = da;
      },
    })
  );

  // Phase 40: Selection
  if (options.enableSelection !== false) {
    pluginHost.use(
      createSelectionPlugin({
        enableMultiSelection: options.enableMultiSelection,
        selectionType: options.selectionType,
      })
    );
  }

  const getMutationService = () => ctx.engineBridge?.mutations;
  const isStagedMode = () => ctx.optionsManager.getOptions().dataMode === 'backend';

  // Editing and clipboard writes use the same coordinates, accessor and staging policy.
  const writeOptions = {
    options,
    state: ctx.state,
    container: ctx.container,
    events,
    getColumnModel: () => columnModel,
    getDataAccessor: () => dataAccessor,
    getMutationService,
    isStagedMode,
  };
  pluginHost.use(createEditingPlugin(writeOptions));

  // Phase 46: Keyboard navigation
  if (options.enableKeyboardNavigation !== false) {
    pluginHost.use(
      createKeyboardPlugin({
        options,
        state: ctx.state,
        container: ctx.container,
      })
    );
  }

  pluginHost.use(createClipboardPlugin(writeOptions));

  // Phase 50: Scroll, Viewport
  pluginHost.use(createScrollPlugin());
  pluginHost.use(createViewportPlugin());

  // Phase 60: Column
  pluginHost.use(createColumnPlugin({ options, events, getDataAccessor: () => dataAccessor }));

  // Phase 70: Header
  pluginHost.use(
    createHeaderPlugin({
      options,
      events,
      getColumnModel: () => columnModel,
    })
  );

  // Phase 80: Pagination
  if (options.pagination?.enabled) {
    pluginHost.use(createPaginationPlugin({ options }));
  }

  // Phase 100: Resize (window)
  pluginHost.use(createResizePlugin({ debounceMs: 150 }));

  // Phase 170: Undo/Redo
  pluginHost.use(
    createUndoRedoPlugin({
      ...options.undoRedo,
      state: ctx.state,
      getMutationService,
      isStagedMode,
    })
  );

  // Phase 250: Lifecycle
  pluginHost.use(
    createLifecyclePlugin({
      options,
      state: ctx.state,
      container: ctx.container,
      events,
      getColumnModel: () => columnModel,
      getDataAccessor: () => dataAccessor,
      setColumnModel: (cm: any) => {
        columnModel = cm;
      },
      setSelectionChecker: (checker: ((row: number, col: number) => boolean) | null) => {
        selectionChecker = checker;
      },
    })
  );

  // Setup pipeline computeds
  ctx.pipelineRegistry.setupCoreComputeds(store);
  registerViewFocus(ctx);

  // Expose closures for late-binding references
  (ctx as any)._setColumnModel = (cm: any) => {
    columnModel = cm;
  };
  (ctx as any)._setDataAccessor = (da: any) => {
    dataAccessor = da;
  };
  (ctx as any)._getColumnModel = () => columnModel;
  (ctx as any)._getDataAccessor = () => dataAccessor;

  installOptionalPlugins(ctx, {
    getColumnModel: () => columnModel,
    getDataAccessor: () => dataAccessor,
    setDataAccessor: (da: any) => {
      dataAccessor = da;
    },
  });
}
