import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { gridAdapter, buildPluginRefMap, syncPlugins, captureGridView, createGridExtensions, Zengrid, type GridOptions } from '@zengrid/core';
import { TemplateBridgeService } from '../services/template-bridge.service';
import { ZenGridModelsDirective } from './zen-grid-models';
import {
  buildInitialGridOptions,
  teardownGridInstance,
  wireGridEvents,
  type EventBinding,
} from './zen-grid-lifecycle';
import {
  collectOptionalOptions,
  diffOptionSnapshot,
  seedOptionSnapshot,
  type DiffedOptionKey,
} from './zen-grid-options';
import { ZenGridSignalController } from './zen-grid-signals';

@Component({
  selector: 'zen-grid',
  standalone: true,
  providers: [TemplateBridgeService],
  template: `
    <div #gridContainer class="zen-grid-container"></div>
    <div style="display:none"><ng-content></ng-content></div>
  `,
  styles: [`
    :host { display: block; position: relative; height: 100%; }
    .zen-grid-container { width: 100%; height: 100%; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZenGridComponent extends ZenGridModelsDirective {
  private pluginRefs = buildPluginRefMap([]);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  protected override readonly signalCtrl = new ZenGridSignalController();

  private readonly gridContainerRef = viewChild<ElementRef<HTMLElement>>('gridContainer');

  private attached?: ReturnType<typeof createGridExtensions>;
  private readonly prevOptions: Partial<Record<DiffedOptionKey, unknown>> = {};
  private eventHandlers: EventBinding[] = [];

  readonly dataStatus = this.signalCtrl.dataStatus;
  readonly canUndo = this.signalCtrl.canUndo;
  readonly canRedo = this.signalCtrl.canRedo;
  readonly isEditing = this.signalCtrl.isEditing;
  readonly displayedRowCount = this.signalCtrl.displayedRowCount;
  readonly pendingCount = this.signalCtrl.pendingCount;
  readonly conflictCount = this.signalCtrl.conflictCount;
  readonly errorCount = this.signalCtrl.errorCount;
  readonly dirtyRowCount = this.signalCtrl.dirtyRowCount;
  readonly isDirty = this.signalCtrl.isDirty;
  readonly revision = this.signalCtrl.revision;
  private readonly outputMap = this.buildOutputMap();
  constructor() {
    super();
    this.destroyRef.onDestroy(() => this.teardown());
    afterNextRender(() => this.ngZone.runOutsideAngular(() => this.initGrid()));
    this.registerEffects();
  }

  private registerEffects(): void {
    effect(() => {
      const plugins = this.plugins();
      const next = this.extensions();
      const current = this.getOptionEntries();
      if (!this.gridReady) { seedOptionSnapshot(this.prevOptions, current); return; }
      const previous = { ...this.prevOptions } as Partial<GridOptions>;
      const { changed, hasChanges } = diffOptionSnapshot(this.prevOptions, current);
      this.runGridEffect(() => {
        if (this.grid && (gridAdapter.requiresGridReplacement(previous, { ...previous, ...changed })
          || 'getRowId' in changed || 'getRowVersion' in changed)) {
          const restore = this.grid.getStore().get('rows.raw') === this.data()
            ? captureGridView(this.grid) : undefined;
          this.teardown();
          this.initGrid(restore, true);
          this.pendingModelDataSync = this.data();
          return;
        }
        if (this.grid) {
          syncPlugins(this.grid, this.pluginRefs, plugins);
          this.pluginRefs = buildPluginRefMap(plugins);
        }
        this.attached?.update(next);
        if (hasChanges) this.grid?.updateOptions(changed);
      });
    });
    effect(() => {
      const data = this.data();
      if (!this.gridReady || this.getResolvedDataMode() !== 'frontend') return;
      const alreadyApplied = this.pendingModelDataSync === data;
      this.pendingModelDataSync = null;
      if (alreadyApplied) return;
      this.runGridEffect(() => {
        if (this.grid) gridAdapter.replaceGridRows(this.grid, Array.isArray(data) ? data : []);
        this.signalCtrl.syncFromGrid(this.grid);
      });
    });
    effect(() => {
      const cols = this.getComponentColumns();
      if (!this.gridReady) return;
      this.runGridEffect(() => {
        this.registerColumnHeaderRenderers();
        if (cols !== undefined) this.grid?.updateOptions({ columns: cols });
      });
    });
    this.registerModelEffects();
  }

  private registerColumnHeaderRenderers(): void {
    if (!this.grid) return;
    for (const child of this.columnChildren()) {
      const reg = child.getHeaderRendererRegistration(this.templateBridge);
      if (reg) this.grid.registerHeaderRenderer(reg.name, reg.renderer);
    }
  }

  private teardown(): void {
    this.gridReady = false;
    try {
      this.attached?.dispose();
    } finally {
      this.attached = undefined;
      this.pluginRefs.clear();
      teardownGridInstance(this.grid, this.eventHandlers, this.signalCtrl);
      this.grid = null;
      this.templateBridge.destroyAll();
    }
  }

  private initGrid(restore?: (grid: Zengrid) => void, replacing = false): void {
    const containerRef = this.gridContainerRef();
    if (!containerRef) return;

    const options = buildInitialGridOptions(
      this.globalConfig,
      this.getResolvedRowCount(),
      this.getResolvedColCount(),
      collectOptionalOptions(this.getOptionEntries()),
      this.getResolvedRowHeight(),
      this.getResolvedColWidth(),
      this.getComponentColumns(),
    );

    this.grid = new Zengrid(containerRef.nativeElement, options);
    try {
      this.registerColumnHeaderRenderers();
      this.eventHandlers = wireGridEvents(this.grid, this.outputMap, this.signalCtrl, this.ngZone, this.cdr, {
        onSelection: (ranges) => { this.pendingSelectionSync = ranges; this.selection.set(ranges); },
        onSort: (s) => { this.pendingSortSync = s; this.sortState.set(s); },
        onFilter: (f) => { this.pendingFilterSync = f; this.filterState.set(f); },
      });
      this.signalCtrl.connect(this.grid);
      syncPlugins(this.grid, this.pluginRefs, this.plugins());
      this.pluginRefs = buildPluginRefMap(this.plugins());

      const dataValue = this.data();
      if (this.getResolvedDataMode() === 'frontend' && Array.isArray(dataValue)) {
        this.grid.setData(dataValue);
      }

      this.grid.render();
      if (restore) restore(this.grid);
      else this.applyInitialModels(this.grid, replacing);
      this.attached = createGridExtensions(this.grid);
      this.attached.update(this.extensions());
    } catch (error) {
      this.teardown();
      throw error;
    }
    this.gridReady = true;
    this.signalCtrl.syncFromGrid(this.grid);
  }
}
