import { Directive, contentChildren, inject, input, model, type InputSignal } from '@angular/core';
import type {
  CellOverflowConfig,
  CellRange,
  ColumnDef,
  FilterModel,
  GridOptions,
  GridExtension,
  GridPlugin,
  LoadingConfig,
  PaginationConfig,
  RendererCacheConfig,
  RowHeightConfig,
  SortIcons,
  SortState,
} from '@zengrid/core';
import { resolveOperationMode, type OperationMode } from '@zengrid/shared';
import { TemplateBridgeService } from '../services/template-bridge.service';
import { ZEN_GRID_CONFIG } from '../services/zen-grid-config.token';
import { ZenColumnComponent } from './zen-column.component';
import { ZenGridApiBaseDirective } from './zen-grid-api-base';
import { DIFFED_OPTION_KEYS, type DiffedOptionKey } from './zen-grid-options';

/**
 * Abstract base directive declaring all signal inputs, two-way models, and
 * option resolution helpers for `ZenGridComponent`.
 */
@Directive()
export abstract class ZenGridInputsDirective extends ZenGridApiBaseDirective {
  protected readonly templateBridge = inject(TemplateBridgeService);
  protected readonly globalConfig = inject(ZEN_GRID_CONFIG, { optional: true });
  protected readonly columnChildren = contentChildren(ZenColumnComponent);
  protected readonly explicitInputs = new Set<'rowHeight' | 'colWidth' | 'columns'>();

  // --- Core Inputs (rowCount / colCount optional in frontend mode) ---
  readonly rowCount = input<number | undefined>(undefined);
  readonly colCount = input<number | undefined>(undefined);
  readonly rowHeight = input<number | number[], number | number[]>(30, {
    transform: (value: number | number[]) => this.markExplicitInput('rowHeight', value),
  });
  readonly colWidth = input<number | number[], number | number[]>(100, {
    transform: (value: number | number[]) => this.markExplicitInput('colWidth', value),
  });
  readonly columns = input<ColumnDef[], ColumnDef[]>([], {
    transform: (value: ColumnDef[]) => this.markExplicitInput('columns', value),
  });

  // --- Feature Inputs ---
  readonly enableSelection = input<boolean | undefined>(undefined);
  readonly enableMultiSelection = input<boolean | undefined>(undefined);
  readonly selectionType = input<'cell' | 'row' | 'column' | 'range' | undefined>(undefined);
  readonly enableColumnResize = input<boolean | undefined>(undefined);
  readonly enableColumnDrag = input<boolean | undefined>(undefined);
  readonly enableKeyboardNavigation = input<boolean | undefined>(undefined);
  readonly enableA11y = input<boolean | undefined>(undefined);
  readonly enableCellPooling = input<boolean | undefined>(undefined);
  readonly hideLastColumnBorder = input<boolean | undefined>(undefined);

  // --- Mode & Backend Callback Inputs ---
  readonly dataMode = input<OperationMode | undefined>(undefined);
  readonly onDataRequest = input<GridOptions['onDataRequest']>(undefined);
  readonly onLoadMoreRows = input<GridOptions['onLoadMoreRows']>(undefined);

  // --- Config Object Inputs ---
  readonly theme = input<GridOptions['theme']>(undefined);
  readonly undoRedo = input<GridOptions['undoRedo']>(undefined);
  readonly pagination = input<PaginationConfig | undefined>(undefined);
  readonly loading = input<LoadingConfig | undefined>(undefined);
  readonly infiniteScrolling = input<GridOptions['infiniteScrolling']>(undefined);
  readonly rowHeightMode = input<'fixed' | 'auto' | 'content-aware' | undefined>(undefined);
  readonly rowHeightConfig = input<RowHeightConfig | undefined>(undefined);
  readonly headerHeight = input<GridOptions['headerHeight']>(undefined);
  readonly columnResize = input<GridOptions['columnResize']>(undefined);
  readonly columnDrag = input<GridOptions['columnDrag']>(undefined);
  readonly cellOverflow = input<CellOverflowConfig | undefined>(undefined);
  readonly editing = input<GridOptions['editing']>(undefined);
  readonly autoResize = input<boolean | undefined>(undefined);
  readonly overscanRows = input<number | undefined>(undefined);
  readonly overscanCols = input<number | undefined>(undefined);
  readonly sortIcons = input<SortIcons | undefined>(undefined);
  readonly rendererCache = input<RendererCacheConfig | undefined>(undefined);

  // --- Callback Inputs ---
  readonly onScrollCallback = input<GridOptions['onScroll']>(undefined);
  readonly onCellClickCallback = input<GridOptions['onCellClick']>(undefined);
  readonly onCellDoubleClickCallback = input<GridOptions['onCellDoubleClick']>(undefined);
  readonly onCellContextMenuCallback = input<GridOptions['onCellContextMenu']>(undefined);
  readonly onSelectionChangeCallback = input<GridOptions['onSelectionChange']>(undefined);
  readonly onPageChangeCallback = input<GridOptions['onPageChange']>(undefined);
  readonly onColumnWidthsChangeCallback = input<GridOptions['onColumnWidthsChange']>(undefined);

  /** Managers attach after render and are released before grid destruction. */
  readonly extensions = input<readonly GridExtension[]>([]);
  readonly spanProvider = input<GridOptions['spanProvider']>(undefined);
  readonly pinProvider = input<GridOptions['pinProvider']>(undefined);
  readonly rowStyleProvider = input<GridOptions['rowStyleProvider']>(undefined);
  readonly cellStyleProvider = input<GridOptions['cellStyleProvider']>(undefined);
  readonly colPinProvider = input<GridOptions['colPinProvider']>(undefined);
  readonly colGroupProvider = input<GridOptions['colGroupProvider']>(undefined);
  readonly fullWidthProvider = input<GridOptions['fullWidthProvider']>(undefined);
  readonly getRowId: InputSignal<GridOptions['getRowId']> = input<GridOptions['getRowId']>(undefined);
  readonly getRowVersion: InputSignal<GridOptions['getRowVersion']> = input<GridOptions['getRowVersion']>(undefined);

  // --- Plugin Input ---
  readonly plugins = input<GridPlugin[]>([]);

  // --- Two-way Model Signals (currentPage is 0-based to match core) ---
  readonly data = model<any[][]>([]);
  readonly selection = model<CellRange[]>([]);
  readonly sortState = model<SortState[]>([]);
  readonly filterState = model<FilterModel[]>([]);
  readonly currentPage = model<number>(0);

  protected override applyModelData(data: any[][]): void { this.data.set(data); }
  protected override applyModelCurrentPage(page: number): void { this.currentPage.set(page); }
  private markExplicitInput<T>(name: 'rowHeight' | 'colWidth' | 'columns', value: T): T {
    this.explicitInputs.add(name);
    return value;
  }
  protected getResolvedRowCount(): number {
    const explicit = this.rowCount();
    if (explicit !== undefined) return explicit;
    const data = this.data();
    return Array.isArray(data) ? data.length : 0;
  }
  protected getResolvedColCount(): number {
    const explicit = this.colCount();
    if (explicit !== undefined) return explicit;
    const children = this.columnChildren();
    if (children.length > 0) return children.length;
    const cols = this.columns();
    if (cols.length > 0) return cols.length;
    const data = this.data();
    return Array.isArray(data) && Array.isArray(data[0]) ? data[0].length : 0;
  }
  protected getConfiguredDataMode(): OperationMode | undefined {
    return this.dataMode() ?? (this.globalConfig?.dataMode as OperationMode | undefined);
  }
  protected override getResolvedDataMode(): 'frontend' | 'backend' {
    return resolveOperationMode(
      { mode: this.getConfiguredDataMode(), callback: this.onDataRequest() ?? this.globalConfig?.onDataRequest },
      { rowCount: this.getResolvedRowCount() },
    );
  }
  protected getResolvedRowHeight(): number | number[] {
    const configured = this.globalConfig?.rowHeight;
    return this.explicitInputs.has('rowHeight') || configured === undefined ? this.rowHeight() : configured;
  }
  protected getResolvedColWidth(): number | number[] {
    const configured = this.globalConfig?.colWidth;
    return this.explicitInputs.has('colWidth') || configured === undefined ? this.colWidth() : configured;
  }
  protected getComponentColumns(): ColumnDef[] | undefined {
    const children = this.columnChildren();
    if (children.length > 0) return children.map((c) => c.toColumnDef(this.templateBridge));
    const inputColumns = this.columns();
    if (this.explicitInputs.has('columns') || inputColumns.length > 0) return inputColumns;
    return undefined;
  }

  protected getOptionEntries(): ReadonlyArray<readonly [DiffedOptionKey, unknown]> {
    return DIFFED_OPTION_KEYS.map((key) => {
      switch (key) {
        case 'rowHeight': return [key, this.getResolvedRowHeight()];
        case 'colWidth': return [key, this.getResolvedColWidth()];
        case 'dataMode': return [key, this.getConfiguredDataMode()];
        case 'onScroll': return [key, this.onScrollCallback()];
        case 'onCellClick': return [key, this.onCellClickCallback()];
        case 'onCellDoubleClick': return [key, this.onCellDoubleClickCallback()];
        case 'onCellContextMenu': return [key, this.onCellContextMenuCallback()];
        case 'onSelectionChange': return [key, this.onSelectionChangeCallback()];
        case 'onPageChange': return [key, this.onPageChangeCallback()];
        case 'onColumnWidthsChange': return [key, this.onColumnWidthsChangeCallback()];
        default: return [key, this[key]()];
      }
    });
  }
}
