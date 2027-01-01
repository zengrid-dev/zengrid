// Resolve every published feature guide to one implementation family, including
// guides which exercise multiple variations of the same underlying manager.
const community = [
  [/^cells\/(getting-values|view-refresh)$/, 'RowsApi'],
  [/^cells\//, 'CellRenderer'],
  [/^columns\/column-sizing$/, 'ColumnModel'],
  [/^columns\/column-moving$/, 'ColumnReorderPlugin'],
  [/^columns\/(custom-components|column-headers)$/, 'HeaderRenderer'],
  [/^columns\/(column-definitions|configuration)$/, 'ColumnApi'],
  [/^editing\//, 'EditingApi'],
  [/^filters\//, 'FilterApi'],
  [/^rows\/(accessing-rows|row-data)$/, 'RowsApi'],
  [/^rows\/row-height$/, 'VariableHeightProvider'],
  [/^rows\/row-pagination$/, 'PaginationApi'],
  [/^rows\/row-sorting$/, 'SortApi'],
  [/^selection\//, 'SelectionApi'],
  [/^interactivity\//, 'ARIAManager'],
  [/^(performance\/scrolling-performance|virtual-scrolling)$/, 'VirtualScroller'],
  [/^accessories\/provided-overlays$/, 'loading'],
  [/^server-side\/row-models$/, 'DataRequestState'],
  [/^import-export\/csv-export$/, 'CSVExporter'],
  [/^rendering\/theming$/, 'ThemeBuilder'],
  [/^state-lifecycle$/, 'GridEvents'],
];
const enterprise = [
  [/^cells\/expressions$/, 'FormulaEngine'],
  [/^cells\/highlighting-changes$/, 'changeHighlight'],
  [/^cells\/notes$/, 'cellNotes'],
  [/^columns\/(auto-generate-columns|calculated-columns)$/, 'calculatedColumn'],
  [/^columns\/column-groups$/, 'columnGroups'],
  [/^columns\/column-pinning$/, 'columnPinning'],
  [/^columns\/column-state$/, 'ColumnStateManager'],
  [/^editing\/(async-values|provided\/search-select)$/, 'selectEditor'],
  [/^editing\/batch\/row-data$/, 'batchRowData'],
  [/^editing\/full-row$/, 'fullRowEditing'],
  [/^editing\/undo-redo$/, 'undoRedo'],
  [/^editing\/validation$/, 'cellValidation'],
  [/^filters\/bigint-filter$/, 'bigintFilter'],
  [/^filters\/filter-(styling|templates)$/, 'filterTemplates'],
  [/^filters\//, 'setFilter'],
  [/^row-grouping\//, 'rowGrouping'],
  [/^row-spanning$/, 'rowSpanning'],
  [/^rows\/full-row-cells$/, 'fullWidthRows'],
  [/^rows\/row-dragging\//, 'RowDragManager'],
  [/^rows\/row-numbers$/, 'rowNumberColumn'],
  [/^rows\/row-pinning$/, 'rowPinning'],
  [/^rows\/styling-rows$/, 'rowStyling'],
  [/^selection\/(fill-handle|range-handle)$/, 'fillHandle'],
];

export function linkGuide({ path, tier }, matrix) {
  const slug = path.replace(/^features\//, '').replace(/\.mdx$/, '');
  const rules = tier === 'enterprise' ? enterprise : community;
  const key = rules.find(([pattern]) => pattern.test(slug))?.[1];
  const pkg = tier === 'enterprise' ? 'enterprise' : 'core';
  const row = matrix.find((m) => m.pkg === pkg && (m.api.includes(key) || m.inputs.includes(key)));
  if (!row) throw Error('No matching ' + tier + ' feature for ' + path);
  return row;
}
