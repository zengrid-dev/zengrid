import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  afterNextRender,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Zengrid } from '@zengrid/core';
import type { CellRange, FilterModel, SortState } from '@zengrid/core';
import { TemplateBridgeService } from '../services/template-bridge.service';
import { ZenGridInputsDirective } from './zen-grid-inputs';
import {
  applySelectionRanges,
  buildInitialGridOptions,
  installMissingGridPlugins,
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
    @if (_isBrowser) {
      <div #gridContainer class="zen-grid-container"></div>
    } @else {
      <div class="zen-grid-placeholder" [style.height.px]="placeholderHeight"></div>
    }
    <div style="display:none"><ng-content></ng-content></div>
  `,
  styles: [`
    :host { display: block; position: relative; height: 100%; }
    .zen-grid-container { width: 100%; height: 100%; }
    .zen-grid-placeholder { width: 100%; background: #f5f5f5; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZenGridComponent extends ZenGridInputsDirective {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  protected override readonly signalCtrl = new ZenGridSignalController();

  readonly _isBrowser = isPlatformBrowser(this.platformId);
  private readonly gridContainerRef = viewChild<ElementRef<HTMLElement>>('gridContainer');

  private gridReady = false;
  private pendingSelectionSync: CellRange[] | null = null;
  private pendingSortSync: SortState[] | null = null;
  private pendingFilterSync: FilterModel[] | null = null;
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
  get placeholderHeight(): number {
    const h = this.getResolvedRowHeight();
    return this.getResolvedRowCount() * (typeof h === 'number' ? h : 30);
  }
  constructor() {
    super();
    this.destroyRef.onDestroy(() => {
      teardownGridInstance(this.grid, this.eventHandlers, this.signalCtrl);
      this.grid = null;
      this.gridReady = false;
      this.templateBridge.destroyAll();
    });
    afterNextRender(() => this.ngZone.runOutsideAngular(() => this.initGrid()));
    this.registerEffects();
  }

  private registerEffects(): void {
    effect(() => {
      const plugins = this.plugins();
      if (!this.gridReady || !this.grid) return;
      this.ngZone.runOutsideAngular(() => installMissingGridPlugins(this.grid!, plugins));
    });
    effect(() => {
      const data = this.data();
      if (!this.gridReady || this.getResolvedDataMode() !== 'frontend') return;
      if (this.pendingModelDataSync === data) { this.pendingModelDataSync = null; return; }
      this.ngZone.runOutsideAngular(() => {
        this.grid?.setData(Array.isArray(data) ? data : []);
        this.signalCtrl.syncFromGrid(this.grid);
      });
    });
    effect(() => {
      this.columnChildren();
      this.columns();
      if (!this.gridReady) return;
      this.ngZone.runOutsideAngular(() => {
        this.registerColumnHeaderRenderers();
        const cols = this.getComponentColumns();
        if (cols !== undefined) this.grid?.updateOptions({ columns: cols });
      });
    });
    effect(() => {
      const ranges = this.selection();
      if (!this.gridReady || !this.grid) return;
      if (this.pendingSelectionSync === ranges) { this.pendingSelectionSync = null; return; }
      this.ngZone.runOutsideAngular(() => applySelectionRanges(this.grid!, ranges));
    });
    effect(() => {
      const sortState = this.sortState();
      if (!this.gridReady) return;
      if (this.pendingSortSync === sortState) { this.pendingSortSync = null; return; }
      this.ngZone.runOutsideAngular(() => this.grid?.sort.setState(sortState));
    });
    effect(() => {
      const filterState = this.filterState();
      if (!this.gridReady) return;
      if (this.pendingFilterSync === filterState) { this.pendingFilterSync = null; return; }
      this.ngZone.runOutsideAngular(() => this.grid?.filter.setState(filterState));
    });
    effect(() => {
      const page = this.currentPage();
      if (!this.gridReady || !this.grid) return;
      if (this.grid.pagination.getCurrentPage() !== page) {
        this.ngZone.runOutsideAngular(() => this.grid?.pagination.goTo(page));
      }
    });
    effect(() => {
      const current = this.getOptionEntries();
      if (!this.gridReady) { seedOptionSnapshot(this.prevOptions, current); return; }
      const { changed, hasChanges } = diffOptionSnapshot(this.prevOptions, current);
      if (hasChanges) this.ngZone.runOutsideAngular(() => this.grid?.updateOptions(changed));
    });
  }

  private registerColumnHeaderRenderers(): void {
    if (!this.grid) return;
    for (const child of this.columnChildren()) {
      const reg = child.getHeaderRendererRegistration(this.templateBridge);
      if (reg) this.grid.registerHeaderRenderer(reg.name, reg.renderer);
    }
  }

  private initGrid(): void {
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
    this.registerColumnHeaderRenderers();
    this.eventHandlers = wireGridEvents(this.grid, this.outputMap, this.signalCtrl, this.ngZone, this.cdr, {
      onSelection: (ranges) => { this.pendingSelectionSync = ranges; this.selection.set(ranges); },
      onSort: (s) => { this.pendingSortSync = s; this.sortState.set(s); },
      onFilter: (f) => { this.pendingFilterSync = f; this.filterState.set(f); },
    });
    this.signalCtrl.connect(this.grid);
    installMissingGridPlugins(this.grid, this.plugins());

    const dataValue = this.data();
    if (this.getResolvedDataMode() === 'frontend' && Array.isArray(dataValue)) {
      this.grid.setData(dataValue);
    }

    this.grid.render();
    this.gridReady = true;
    this.signalCtrl.syncFromGrid(this.grid);
  }
}
