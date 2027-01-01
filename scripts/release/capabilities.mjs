// Module families, required exports, adapter inputs, regression spec and primary guide.
// Keep narrower matches first. Unclassified production files stop the release.
const grid = 'grid/__tests__/';
const rules = [];
function add(name,pattern,api,inputs,spec,guide) {
  rules.push({name,pattern,api:api.split(' '),inputs:inputs?inputs.split(' '):[],spec,guide});
}
add('Virtualization and pooling',/^(rendering\/(cache|cell-pool|virtual-scroller|cell-positioner|width-provider)|features\/viewport|plugins\/(rendering|scroll|resize|viewport)|grid\/api\/scroll)/,
  'VirtualScroller CellPool','enableCellPooling overscanRows overscanCols','rendering/virtual-scroller/scroll-compression-integration','virtual-scrolling');
add('Row height',/^(features\/row-height|rendering\/height-provider)/,'VariableHeightProvider','rowHeight','rendering/height-provider/height-provider','rows/row-height');
add('Column resize',/^features\/column-resize/,'ColumnModel','enableColumnResize columnResize',grid+'column-state-api','columns/column-sizing');
add('Column reorder',/^features\/column-drag/,'ColumnReorderPlugin','enableColumnDrag columnDrag',grid+'dynamic-column-bindings','columns/column-moving');
add('Column bands',/^(features\/column-groups|rendering\/col-group)/,'ColumnGroupModel','colGroupProvider','rendering/col-group/col-group','columns/column-groups');
add('Pinned columns',/^rendering\/col-pin/,'ColumnPinPlugin','colPinProvider','rendering/col-pin/col-pin','columns/column-pinning');
add('Column visibility and state',/^(features\/columns|plugins\/column|grid\/api\/column|types\/column)/,'ColumnVisibilityPlugin ColumnApi','columns',grid+'column-state-api','columns/column-state');
add('Headers',/^(rendering\/headers|plugins\/header|types\/header)/,'HeaderRenderer','headerHeight','plugins/header/header-render-params','columns/column-headers');
add('Row pinning',/^rendering\/row-pin/,'GridOptions','pinProvider','rendering/row-pin/pinned-rows-renderer','rows/row-pinning');
add('Row spans',/^rendering\/row-span/,'GridOptions','spanProvider',grid+'grid-viewport-bridge','row-spanning');
add('Full-width rows',/^rendering\/full-width/,'GridOptions','fullWidthProvider','rendering/full-width/full-width','rows/full-row-cells');
add('Selection and ranges',/^(selection|features\/(hit-testing|selection)|plugins\/selection|grid\/api\/selection|rendering\/spatial)/,
  'SelectionApi','selection enableMultiSelection',grid+'selection-sorted-view','selection/overview');
add('Autofill',/^(features\/autofill|grid\/api\/autofill)/,'AutofillApi','','features/autofill/__tests__/autofill-manager','selection/fill-handle');
add('Clipboard',/^(features\/copy-paste|plugins\/clipboard)/,'ClipboardManager','','features/copy-paste/clipboard-manager','editing/batch/row-data');
add('Editing, validation and editors',/^(editing|datetime-core|grid\/api\/editing|plugins\/editing|public\/editors)/,
  'EditingApi TextEditor CellEditor','editing columns',grid+'editing-api','editing/overview');
add('Undo and redo',/^(features\/undo-redo|plugins\/undo-redo|grid\/api\/undo)/,'UndoRedoApi','undoRedo','plugins/__tests__/undo-redo-plugin','editing/undo-redo');
add('Quick and column filters',/^(features\/filtering|plugins\/(async-)?filter|types\/filter|grid\/api\/filter|rendering\/filter)/,
  'FilterApi createAsyncFilterPlugin','filterState',grid+'quick-filter-columns','filters/quick-filter');
add('Single, multi and asynchronous sorting',/^(features\/sorting|plugins\/(async-)?sort|types\/sort|grid\/api\/sort)/,
  'SortApi MultiColumnSorter createAsyncSortPlugin','sortState',grid+'backend-sort-mode','rows/row-sorting');
add('Pagination',/^(features|plugins|grid\/api|types)\/pagination/,'PaginationApi','pagination currentPage',grid+'pagination-liveness','rows/row-pagination');
add('Infinite scroll',/^(plugins\/infinite-scroll)/,'Zengrid','infiniteScrolling onLoadMoreRows','plugins/infinite-scroll/infinite-scroll-plugin','server-side/row-models');
add('Backend requests',/^(features\/query|grid\/query|plugins\/(data|query)|types\/query)/,'DataRequestState','dataMode onDataRequest',grid+'backend-data-mode','server-side/row-models');
add('Stable identities and data',/^(data|types\/data|grid\/(reload|view-index|api\/rows))/,'RowsApi','data getRowId getRowVersion',grid+'live-edit-identity','rows/row-data');
add('Mutations, patches, proposals and conflicts',/^(reactive|grid\/(engine|mutation)|events\/engine|features\/formulas|utils\/dependency)/,
  'GridEngineSignals GridMutationService','','grid/__tests__/grid-mutation-integration','editing/async-values');
add('Styles and themes',/^(theming|styles|rendering\/(cell-style|row-style)|grid\/grid-theme)/,'ThemeBuilder','theme rowStyleProvider cellStyleProvider','rendering/cell-style/cell-style','/rendering/theming');
add('CSV and TSV export',/^(features\/export|grid\/(grid-export|api\/export))/,'CSVExporter ExportApi','','features/export/csv-exporter','import-export/csv-export');
add('Keyboard, focus and ARIA',/^(keyboard|a11y|touch|i18n|grid\/view-focus|plugins\/keyboard)/,'ARIAManager FocusManager KeyboardNavigator','enableKeyboardNavigation',grid+'interaction-liveness','interactivity/accessibility');
add('Custom cells',/^(rendering\/renderers|public\/rendering|types\/cell)/,'CellRenderer','columns','rendering/renderers/renderers','cells/cell-components');
add('Loading and overlays',/^(overlay|features\/loading|types\/loading)/,'GridOptions','loading',grid+'backend-data-mode','accessories/provided-overlays');
add('Adapter lifecycle and SSR',/^(adapter|grid\/grid-(extensions|view))/,'createGridExtensions gridAdapter','extensions','grid/grid-extensions','/guides/framework-installation');
add('Grid lifecycle, events and plugins',/^(events\/|utils\/|plugins\/(dom|lifecycle|legacy-bridge|core-plugin|index)|grid\/(grid-|api\/(state|index)|index|options-manager|plugin-host)|public\/(features|plugins)|types\/(index|grid)|(index|grid|types)\.ts$)/,
  'Zengrid GridEvents GridPlugin','plugins',grid+'plugin-integration','state-lifecycle');
export const community = rules;
export const commercial = [
  ['Activation and lifecycle',/^(index|activation|styles|entries\/|grid\/(index|grid-handle|data-hooks))/,'activateEnterprise','','activation','/guides/framework-installation'],
  ['Formula evaluation and aggregation',/^(formulas|grid\/spanned-formula)/,'FormulaEngine','','formulas/formula-engine','/guides/enterprise-engines'],
  ['Query execution',/^query/,'QueryEngine','','query/query-engine','/guides/enterprise-engines'],
  ['Excel and PDF',/^export/,'ExcelExporter PDFExporter','','export/export','/guides/enterprise-engines'],
  ['Row grouping and panels',/^grid\/row-group/,'rowGrouping rowGroupPanel','extensions','grid/row-grouping','row-grouping/overview'],
  ['Row dragging',/^grid\/row-drag/,'RowDragManager rowDragColumn','columns','grid/row-drag-manager','rows/row-dragging/managed'],
  ['Row numbering',/^grid\/row-number/,'rowNumberColumn','columns','grid/row-number-column','rows/row-numbers'],
  ['Row pinning',/^grid\/row-pin/,'rowPinning','pinProvider','grid/row-pin-provider','rows/row-pinning'],
  ['Row spanning and outlines',/^grid\/(row-span|region|span-|outline)/,'rowSpanning SpanManager OutlineManager','spanProvider','grid/row-span-provider','row-spanning'],
  ['Full-width rows',/^grid\/full-width/,'fullWidthRows','fullWidthProvider','grid/full-width-rows','rows/full-row-cells'],
  ['Conditional formatting',/^grid\/(conditional|cell-style|row-style)/,'ConditionalFormatEngine cellStyling rowStyling','rowStyleProvider cellStyleProvider','grid/conditional-format','cells/styling-cells'],
  ['Highlighting changes',/^grid\/(change-highlight|highlight)/,'changeHighlight','extensions cellStyleProvider','grid/change-highlight','cells/highlighting-changes'],
  ['Notes',/^grid\/cell-notes/,'cellNotes','extensions','grid/cell-notes','cells/notes'],
  ['Selection and fill handles',/^grid\/selection/,'fillHandle rangeHandle','extensions','grid/selection-handle','selection/range-handle'],
  ['Column pinning and freezing',/^grid\/(column-pin|freeze)/,'columnPinning FreezeManager','colPinProvider','grid/column-pin-provider','columns/column-pinning'],
  ['Column groups',/^grid\/column-group/,'columnGroups','colGroupProvider','grid/column-group-provider','columns/column-groups'],
  ['Column state',/^grid\/column-state/,'ColumnStateManager','','grid/column-state-manager','columns/column-state'],
  ['Calculated and generated columns',/^grid\/(auto-generate|calculated)/,'calculatedColumn autoGenerateColumns','columns','grid/calculated-column','columns/calculated-columns'],
  ['Batch updates',/^grid\/batch/,'batchRowData','extensions','grid/batch-row-data','editing/batch/row-data'],
  ['Full-row editing',/^grid\/full-row/,'fullRowEditing','extensions editing','grid/full-row-editing','editing/full-row'],
  ['Undo shortcuts',/^grid\/undo/,'undoRedo','extensions','grid/undo-redo','editing/undo-redo'],
  ['Validation',/^grid\/cell-validation/,'cellValidation','columns','grid/cell-validation','editing/validation'],
  ['Editor components',/^grid\/(date-|checkbox-|number-|select-|popup-|rich-select)/,'dateEditor checkboxEditor numberEditor selectEditor popupEditor','columns','grid/rich-select-editor','editing/edit-components'],
  ['Set Filter',/^grid\/set-filter/,'setFilter setFilterApi','columns','grid/set-filter-api','filters/list-filter-api'],
  ['Custom filters',/^grid\/bigint/,'bigintFilter','columns','grid/bigint-filter','filters/bigint-filter'],
  ['Filter templates and styling',/^grid\/filter/,'filterTemplates filterTheme','extensions','grid/filter-template-manager','filters/filter-templates'],
].map(([name,pattern,api,inputs,spec,guide])=>({name,pattern,api:api.split(' '),inputs:inputs?inputs.split(' '):[],spec,guide}));
