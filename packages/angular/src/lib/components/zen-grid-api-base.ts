import { gridAdapter } from '@zengrid/core';
import { Directive } from '@angular/core';
import type {
  CellRef,
  ColumnApi,
  ColumnConstraints,
  ColumnStateSnapshot,
  EditingApi,
  ExportApi,
  FilterApi,
  FilterModel,
  GridApiImpl,
  GridEngineSignals,
  GridExportOptions,
  GridOptions,
  GridPlugin,
  GridStateSnapshot,
  HeaderRenderer,
  PaginationApi,
  PluginHost,
  ScrollApi,
  SelectionApi,
  SortApi,
  SortState,
  StateApi,
  UndoRedoApi,
  VisibleRange,
  Zengrid,
} from '@zengrid/core';
import { ZenGridEventsDirective } from './zen-grid-events';
import type { ZenGridSignalController } from './zen-grid-signals';

/**
 * Abstract base directive exposing typed namespace handles and delegation
 * methods for `ZenGridComponent`. Return types use portable `@zengrid/core`
 * types so ng-packagr / declaration emit never leaks internal engine paths
 * (TS2742).
 */
@Directive()
export abstract class ZenGridApiBaseDirective extends ZenGridEventsDirective {
  protected grid: Zengrid | null = null;
  protected pendingModelDataSync: any[][] | null = null;
  protected readonly signalCtrl: ZenGridSignalController = null!;

  protected abstract getResolvedDataMode(): 'frontend' | 'backend';
  protected abstract applyModelData(data: any[][]): void;
  protected abstract applyModelCurrentPage(page: number): void;

  // --- Typed Namespace Handles (portable public types) ---
  get gridInstance(): Zengrid | null { return this.grid; }
  get editingApi(): EditingApi | null { return this.grid?.editing ?? null; }
  get selectionApi(): SelectionApi | null { return this.grid?.selection ?? null; }
  get undoRedoApi(): UndoRedoApi | null { return this.grid?.undoRedo ?? null; }
  get rowsApi(): Zengrid['rows'] | null { return this.grid?.rows ?? null; }
  get sortApi(): SortApi | null { return this.grid?.sort ?? null; }
  get filterApi(): FilterApi | null { return this.grid?.filter ?? null; }
  get paginationApi(): PaginationApi | null { return this.grid?.pagination ?? null; }
  get columnsApi(): ColumnApi | null { return this.grid?.columns ?? null; }
  get scrollApi(): ScrollApi | null { return this.grid?.scroll ?? null; }
  get stateApi(): StateApi | null { return this.grid?.state ?? null; }
  get exportApi(): ExportApi | null { return this.grid?.export ?? null; }
  get changes(): Zengrid['changes'] | null { return this.grid?.changes ?? null; }
  get signals(): GridEngineSignals | null { return this.grid?.signals ?? null; }
  get engine(): Zengrid['engine'] | null { return this.grid?.engine ?? null; }
  get mutations(): Zengrid['mutations'] | null { return this.grid?.mutations ?? null; }

  // --- Core Delegations ---
  render(): void { this.grid?.render(); }
  refresh(): void { this.grid?.refresh(); }
  clearCache(): void { this.grid?.clearCache(); }
  updateCells(cells: CellRef[]): void { this.grid?.updateCells(cells); }
  updateOptions(options: Partial<GridOptions>): void { this.grid?.updateOptions(options); }
  usePlugin(plugin: GridPlugin): void { this.grid?.usePlugin(plugin); }

  setData(data: any[][]): void {
    if (this.getResolvedDataMode() === 'frontend' && this.grid) {
      this.pendingModelDataSync = data;
      gridAdapter.replaceGridRows(this.grid, data);
      this.signalCtrl.syncFromGrid(this.grid);
    }
    this.applyModelData(data);
  }

  getData(row: number, col: number): any { return this.grid?.getData(row, col); }

  // --- Sort / Filter / Export / Pagination ---
  sortColumn(column: number, direction: 'asc' | 'desc' | null = 'asc'): void {
    if (direction === null) this.grid?.sort.clear();
    else this.grid?.sort.apply([{ column, direction }]);
  }
  toggleSort(column: number): void { this.grid?.sort.toggle(column); }
  getSortState(): SortState[] { return this.grid?.sort.getState() ?? []; }
  clearSort(): void { this.grid?.sort.clear(); }
  setSortState(sortState: SortState[]): void { this.grid?.sort.setState(sortState); }
  setFilter(column: number, operator: string, value: any): void { this.grid?.filter.set(column, operator, value); }
  setColumnFilter(column: number, conditions: Array<{ operator: string; value: any }>, logic: 'AND' | 'OR' = 'AND'): void {
    this.grid?.filter.setColumn(column, conditions, logic);
  }
  getFilterState(): FilterModel[] { return this.grid?.filter.getState() ?? []; }
  setFilterState(models: FilterModel[]): void { this.grid?.filter.setState(models); }
  clearFilters(): void { this.grid?.filter.clear(); }
  clearColumnFilter(column: number): void { this.grid?.filter.clearColumn(column); }
  setQuickFilter(query: string, columns?: number[]): void { this.grid?.filter.setQuick(query, columns); }
  clearQuickFilter(): void { this.grid?.filter.clearQuick(); }
  exportCSV(options: GridExportOptions = {}): string { return this.grid?.export.csv(options) ?? ''; }
  exportTSV(options: GridExportOptions = {}): string { return this.grid?.export.tsv(options) ?? ''; }

  goToPage(page: number): void {
    this.grid?.pagination.goTo(page);
    this.applyModelCurrentPage(page);
  }
  nextPage(): void {
    this.grid?.pagination.next();
    this.applyModelCurrentPage(this.grid?.pagination.getCurrentPage() ?? 0);
  }
  previousPage(): void {
    this.grid?.pagination.previous();
    this.applyModelCurrentPage(this.grid?.pagination.getCurrentPage() ?? 0);
  }
  firstPage(): void {
    this.grid?.firstPage();
    this.applyModelCurrentPage(this.grid?.pagination.getCurrentPage() ?? 0);
  }
  lastPage(): void {
    this.grid?.lastPage();
    this.applyModelCurrentPage(this.grid?.pagination.getCurrentPage() ?? 0);
  }
  setPageSize(pageSize: number): void { this.grid?.pagination.setPageSize(pageSize); }
  getCurrentPage(): number { return this.grid?.pagination.getCurrentPage() ?? 0; }
  getPageSize(): number { return this.grid?.pagination.getPageSize() ?? 0; }
  getTotalPages(): number { return this.grid?.pagination.getTotalPages() ?? 0; }

  // --- Columns / State / Scroll / Headers / Diagnostics ---
  resizeColumn(col: number, width: number): void { this.grid?.resizeColumn(col, width); }
  autoFitColumn(col: number): void { this.grid?.autoFitColumn(col); }
  autoFitAllColumns(): void { this.grid?.autoFitAllColumns(); }
  setColumnConstraints(col: number, constraints: ColumnConstraints): void { this.grid?.setColumnConstraints(col, constraints); }
  getColumnState(): ColumnStateSnapshot[] { return this.grid?.columns.getState() ?? []; }
  applyColumnState(state: ColumnStateSnapshot[], options?: { applyWidth?: boolean; applyVisibility?: boolean; applyOrder?: boolean }): void {
    this.grid?.columns.applyState(state, options);
  }
  getStateSnapshot(): GridStateSnapshot | null { return this.grid?.getStateSnapshot() ?? null; }
  applyStateSnapshot(snapshot: GridStateSnapshot): void { this.grid?.applyStateSnapshot(snapshot); }
  scrollToCell(row: number, col: number): void { this.grid?.scrollToCell(row, col); }
  getScrollPosition(): { top: number; left: number } { return this.grid?.getScrollPosition() ?? { top: 0, left: 0 }; }
  getVisibleRange(): VisibleRange | null { return this.grid?.getVisibleRange() ?? null; }
  getScrollElement(): HTMLElement | null { return this.grid?.getScrollElement() ?? null; }
  registerHeaderRenderer(name: string, renderer: HeaderRenderer): void { this.grid?.registerHeaderRenderer(name, renderer); }
  updateHeader(columnIndex: number): void { this.grid?.updateHeader(columnIndex); }
  updateAllHeaders(): void { this.grid?.updateAllHeaders(); }
  refreshHeaders(): void { this.grid?.refreshHeaders(); }
  registerRenderer(name: string, renderer: any): void { this.grid?.registerRenderer(name, renderer); }
  getStats(): any { return this.grid?.getStats(); }
  getDimensions(): { width: number; height: number } { return this.grid?.getDimensions() ?? { width: 0, height: 0 }; }
  getColumnPosition(col: number): { x: number; width: number } { return this.grid?.getColumnPosition(col) ?? { x: 0, width: 0 }; }
  getDataMode(): 'frontend' | 'backend' { return this.grid?.getDataMode() ?? 'frontend'; }
  getStore(): any { return this.grid?.getStore(); }
  getPluginHost(): PluginHost | null { return this.grid?.getPluginHost() ?? null; }
  getGridApi(): GridApiImpl | null { return this.grid?.getGridApi() ?? null; }
}
