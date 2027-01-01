import type { ColumnDef, GridOptions } from '../types';
import type { ZenGridProps } from './types';

export const DEFAULT_ROW_HEIGHT = 30;
export const DEFAULT_COL_WIDTH = 100;

/**
 * Props that map 1:1 onto `GridOptions` keys. Explicit props override values
 * from the `options` passthrough object.
 */
export const OPTION_PROP_KEYS = [
  'spanProvider',
  'pinProvider',
  'rowStyleProvider',
  'cellStyleProvider',
  'colPinProvider',
  'colGroupProvider',
  'fullWidthProvider',
  'getRowId',
  'getRowVersion',
  'enableSelection',
  'enableMultiSelection',
  'selectionType',
  'enableColumnResize',
  'enableColumnDrag',
  'enableKeyboardNavigation',
  'enableA11y',
  'enableCellPooling',
  'hideLastColumnBorder',
  'dataMode',
  'onDataRequest',
  'onLoadMoreRows',
  'pagination',
  'onPageChange',
  'loading',
  'infiniteScrolling',
  'rowHeightMode',
  'rowHeightConfig',
  'headerHeight',
  'columnResize',
  'columnDrag',
  'cellOverflow',
  'editing',
  'autoResize',
  'overscanRows',
  'overscanCols',
  'sortIcons',
  'rendererCache',
  'theme',
  'undoRedo',
] as const satisfies ReadonlyArray<keyof GridOptions & keyof ZenGridProps>;

/**
 * Returns true when the grid operates in frontend data mode (the default).
 */
export function isFrontendMode(props: ZenGridProps): boolean {
  const mode = props.dataMode ?? props.options?.dataMode ?? 'frontend';
  return (
    mode === 'frontend' ||
    (mode === 'auto' && !(props.onDataRequest ?? props.options?.onDataRequest))
  );
}

/**
 * Returns the effective `columns` value, preferring the explicit `columns`
 * prop over `props.options.columns`.
 */
export function getEffectiveColumns(props: ZenGridProps): ColumnDef[] | undefined {
  return props.columns !== undefined ? props.columns : props.options?.columns;
}

/**
 * Maps component props to the `GridOptions` object used to construct the core
 * grid. `data` is not part of `GridOptions` (it goes through `setData`).
 */
export function buildGridOptions(props: ZenGridProps): GridOptions {
  const merged: Record<string, unknown> = { ...(props.options ?? {}) };

  for (const key of OPTION_PROP_KEYS) {
    const value = props[key];
    if (value !== undefined) merged[key] = value;
  }

  const data = props.data ?? props.defaultData;
  merged.rowCount = props.rowCount ?? props.options?.rowCount ?? data?.length ?? 0;
  merged.colCount =
    props.colCount ??
    props.options?.colCount ??
    props.columns?.length ??
    props.options?.columns?.length ??
    data?.[0]?.length ??
    0;
  merged.rowHeight = props.rowHeight ?? props.options?.rowHeight ?? DEFAULT_ROW_HEIGHT;
  merged.colWidth = props.colWidth ?? props.options?.colWidth ?? DEFAULT_COL_WIDTH;
  if (props.columns !== undefined) merged.columns = props.columns;

  return merged as unknown as GridOptions;
}

/**
 * Options snapshot used for re-render diffing. `columns` is excluded because
 * it is tracked separately by reference.
 */
export function snapshotSyncOptions(props: ZenGridProps): Record<string, unknown> {
  const rest = buildGridOptions(props);
  delete rest.columns;
  return { ...rest };
}
