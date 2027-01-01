import type { GridEvents } from '@zengrid/core';

/**
 * Maps core grid event names to the React callback prop that receives the
 * event payload. This is the single source of truth for event wiring and for
 * the `ZenGridEventProps` type.
 */
export const EVENT_PROP_MAP = {
  // Cell events
  'cell:click': 'onCellClick',
  'cell:doubleClick': 'onCellDoubleClick',
  'cell:contextMenu': 'onCellContextMenu',
  'cell:change': 'onCellChange',
  'cell:beforeChange': 'onCellBeforeChange',
  'cell:afterChange': 'onCellAfterChange',

  // Selection events
  'selection:change': 'onSelectionChange',
  'selection:start': 'onSelectionStart',
  'selection:end': 'onSelectionEnd',

  // Editing events
  'edit:start': 'onEditStart',
  'edit:end': 'onEditEnd',
  'edit:commit': 'onEditCommit',
  'edit:cancel': 'onEditCancel',
  'edit:rowStart': 'onEditRowStart',
  'edit:rowCommit': 'onEditRowCommit',
  'edit:rowCancel': 'onEditRowCancel',

  // Scroll events
  scroll: 'onScroll',
  'scroll:start': 'onScrollStart',
  'scroll:end': 'onScrollEnd',

  // Sort events
  'sort:change': 'onSortChange',
  'sort:beforeSort': 'onSortBeforeSort',
  'sort:afterSort': 'onSortAfterSort',

  // Filter events
  'filter:change': 'onFilterChange',
  'filter:beforeFilter': 'onFilterBeforeFilter',
  'filter:afterFilter': 'onFilterAfterFilter',
  'filter:export': 'onFilterExport',
  'filter:start': 'onFilterStart',
  'filter:end': 'onFilterEnd',
  'filter:error': 'onFilterError',
  'filter:clear': 'onFilterClear',

  // Focus events
  'focus:change': 'onFocusChange',
  'focus:in': 'onFocusIn',
  'focus:out': 'onFocusOut',

  // Keyboard events
  'key:down': 'onKeyDown',
  'key:up': 'onKeyUp',
  'key:press': 'onKeyPress',

  // Column events
  'column:resize': 'onColumnResize',
  'column:move': 'onColumnMove',
  'column:hide': 'onColumnHide',
  'column:show': 'onColumnShow',
  'column:dragStart': 'onColumnDragStart',
  'column:drag': 'onColumnDrag',
  'column:dragEnd': 'onColumnDragEnd',
  'column:dragCancel': 'onColumnDragCancel',

  // Header events
  'header:click': 'onHeaderClick',
  'header:doubleClick': 'onHeaderDoubleClick',
  'header:contextMenu': 'onHeaderContextMenu',
  'header:hover': 'onHeaderHover',
  'header:sort:click': 'onHeaderSortClick',
  'header:filter:click': 'onHeaderFilterClick',
  'header:checkbox:change': 'onHeaderCheckboxChange',

  // Lifecycle events
  'render:start': 'onRenderStart',
  'render:end': 'onRenderEnd',
  'data:load': 'onDataLoad',
  'data:change': 'onDataChange',
  'loading:start': 'onLoadingStart',
  'loading:end': 'onLoadingEnd',
  'loading:progress': 'onLoadingProgress',

  // Undo/Redo events
  'undo-redo:change': 'onUndoRedoChange',

  // Destroy
  destroy: 'onDestroy',

  // Error events
  error: 'onError',
  warning: 'onWarning',

  // Row events
  'row:insert': 'onRowInsert',
  'row:delete': 'onRowDelete',
  'row:move': 'onRowMove',

  // Clipboard events
  copy: 'onCopy',
  cut: 'onCut',
  paste: 'onPaste',
} as const satisfies Record<keyof GridEvents, string>;

export type GridEventName = keyof typeof EVENT_PROP_MAP;
export type EventPropName = (typeof EVENT_PROP_MAP)[GridEventName];
