import type { GridOptions } from '@zengrid/core';

export const DIFFED_OPTION_KEYS = [
  'theme',
  'undoRedo',
  'spanProvider',
  'pinProvider',
  'rowStyleProvider',
  'cellStyleProvider',
  'colPinProvider',
  'colGroupProvider',
  'fullWidthProvider',
  'getRowId',
  'getRowVersion',
  'rowHeight',
  'colWidth',
  'selectionType',
  'enableSelection',
  'enableMultiSelection',
  'enableKeyboardNavigation',
  'enableA11y',
  'enableCellPooling',
  'hideLastColumnBorder',
  'enableColumnResize',
  'enableColumnDrag',
  'dataMode',
  'onDataRequest',
  'onLoadMoreRows',
  'pagination',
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
  'onScroll',
  'onCellClick',
  'onCellDoubleClick',
  'onCellContextMenu',
  'onSelectionChange',
  'onPageChange',
  'onColumnWidthsChange',
] as const satisfies ReadonlyArray<keyof GridOptions>;

export type DiffedOptionKey = (typeof DIFFED_OPTION_KEYS)[number];

/**
 * Computes an option patch containing only keys whose values changed since the
 * previous snapshot — including explicit resets back to `undefined`.
 */
export function diffOptionSnapshot(
  prev: Partial<Record<DiffedOptionKey, unknown>>,
  current: ReadonlyArray<readonly [DiffedOptionKey, unknown]>,
): { changed: Partial<GridOptions>; hasChanges: boolean } {
  const changed: Partial<GridOptions> = {};
  let hasChanges = false;

  for (const [key, val] of current) {
    const prevVal = prev[key];
    if (!Object.is(val, prevVal)) {
      (changed as Record<string, unknown>)[key] = val;
      hasChanges = true;
    }
    prev[key] = val;
  }

  return { changed, hasChanges };
}

export function seedOptionSnapshot(
  prev: Partial<Record<DiffedOptionKey, unknown>>,
  current: ReadonlyArray<readonly [DiffedOptionKey, unknown]>,
): void {
  for (const [key, val] of current) {
    prev[key] = val;
  }
}

export function collectOptionalOptions(
  entries: ReadonlyArray<readonly [DiffedOptionKey, unknown]>,
): Partial<GridOptions> {
  const opts: Partial<GridOptions> = {};
  for (const [key, val] of entries) {
    if (val !== undefined) {
      (opts as Record<string, unknown>)[key] = val;
    }
  }
  return opts;
}
