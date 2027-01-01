import { Directive, OutputEmitterRef, output } from '@angular/core';
import type { GridEvents } from '@zengrid/core';

@Directive()
export abstract class ZenGridEventsDirective {
  // Cell events
  readonly cellClick = output<GridEvents['cell:click']>();
  readonly cellDoubleClick = output<GridEvents['cell:doubleClick']>();
  readonly cellContextMenu = output<GridEvents['cell:contextMenu']>();
  readonly cellChange = output<GridEvents['cell:change']>();
  readonly cellBeforeChange = output<GridEvents['cell:beforeChange']>();
  readonly cellAfterChange = output<GridEvents['cell:afterChange']>();

  // Selection events
  readonly selectionChangeEvent = output<GridEvents['selection:change']>({
    alias: 'selectionChanged',
  });
  readonly selectionStart = output<GridEvents['selection:start']>();
  readonly selectionEnd = output<GridEvents['selection:end']>();

  // Editing events
  readonly editStart = output<GridEvents['edit:start']>();
  readonly editEnd = output<GridEvents['edit:end']>();
  readonly editCommit = output<GridEvents['edit:commit']>();
  readonly editCancel = output<GridEvents['edit:cancel']>();
  readonly editRowStart = output<GridEvents['edit:rowStart']>();
  readonly editRowCommit = output<GridEvents['edit:rowCommit']>();
  readonly editRowCancel = output<GridEvents['edit:rowCancel']>();

  // Scroll events
  readonly scroll = output<GridEvents['scroll']>();
  readonly scrollStart = output<GridEvents['scroll:start']>();
  readonly scrollEnd = output<GridEvents['scroll:end']>();

  // Sort events
  readonly sortChange = output<GridEvents['sort:change']>();
  readonly sortBeforeSort = output<GridEvents['sort:beforeSort']>();
  readonly sortAfterSort = output<GridEvents['sort:afterSort']>();

  // Filter events
  readonly filterChange = output<GridEvents['filter:change']>();
  readonly filterBeforeFilter = output<GridEvents['filter:beforeFilter']>();
  readonly filterAfterFilter = output<GridEvents['filter:afterFilter']>();
  readonly filterExport: OutputEmitterRef<GridEvents['filter:export']> = output<GridEvents['filter:export']>();
  readonly filterStart = output<GridEvents['filter:start']>();
  readonly filterEnd = output<GridEvents['filter:end']>();
  readonly filterError = output<GridEvents['filter:error']>();
  readonly filterClear = output<GridEvents['filter:clear']>();

  // Focus events
  readonly focusChange = output<GridEvents['focus:change']>();
  readonly focusIn = output<GridEvents['focus:in']>();
  readonly focusOut = output<GridEvents['focus:out']>();

  // Keyboard events
  readonly keyDown = output<GridEvents['key:down']>();
  readonly keyUp = output<GridEvents['key:up']>();
  readonly keyPress = output<GridEvents['key:press']>();

  // Column events
  readonly columnResizeEvent = output<GridEvents['column:resize']>({ alias: 'columnResize' });
  readonly columnMove = output<GridEvents['column:move']>();
  readonly columnHide = output<GridEvents['column:hide']>();
  readonly columnShow = output<GridEvents['column:show']>();
  readonly columnDragStart = output<GridEvents['column:dragStart']>();
  readonly columnDragEvent = output<GridEvents['column:drag']>({ alias: 'columnDrag' });
  readonly columnDragEnd = output<GridEvents['column:dragEnd']>();
  readonly columnDragCancel = output<GridEvents['column:dragCancel']>();

  // Header events
  readonly headerClick = output<GridEvents['header:click']>();
  readonly headerDoubleClick = output<GridEvents['header:doubleClick']>();
  readonly headerContextMenu = output<GridEvents['header:contextMenu']>();
  readonly headerHover = output<GridEvents['header:hover']>();
  readonly headerSortClick = output<GridEvents['header:sort:click']>();
  readonly headerFilterClick = output<GridEvents['header:filter:click']>();
  readonly headerCheckboxChange = output<GridEvents['header:checkbox:change']>();

  // Lifecycle events
  readonly renderStart = output<GridEvents['render:start']>();
  readonly renderEnd = output<GridEvents['render:end']>();
  readonly dataLoad = output<GridEvents['data:load']>();
  readonly dataChange = output<GridEvents['data:change']>();
  readonly loadingStart = output<GridEvents['loading:start']>();
  readonly loadingEnd = output<GridEvents['loading:end']>();
  readonly loadingProgress = output<GridEvents['loading:progress']>();
  readonly undoRedoChange = output<GridEvents['undo-redo:change']>();
  readonly gridDestroy = output<GridEvents['destroy']>();
  readonly gridError = output<GridEvents['error']>();
  readonly gridWarning = output<GridEvents['warning']>();

  // Row events
  readonly rowInsert = output<GridEvents['row:insert']>();
  readonly rowDelete = output<GridEvents['row:delete']>();
  readonly rowMove = output<GridEvents['row:move']>();

  // Clipboard events
  readonly copy = output<GridEvents['copy']>();
  readonly cut = output<GridEvents['cut']>();
  readonly paste = output<GridEvents['paste']>();

  protected buildOutputMap(): Record<string, OutputEmitterRef<any>> {
    return {
      cellClick: this.cellClick,
      cellDoubleClick: this.cellDoubleClick,
      cellContextMenu: this.cellContextMenu,
      cellChange: this.cellChange,
      cellBeforeChange: this.cellBeforeChange,
      cellAfterChange: this.cellAfterChange,
      selectionChange: this.selectionChangeEvent,
      selectionStart: this.selectionStart,
      selectionEnd: this.selectionEnd,
      editStart: this.editStart,
      editEnd: this.editEnd,
      editCommit: this.editCommit,
      editCancel: this.editCancel,
      editRowStart: this.editRowStart,
      editRowCommit: this.editRowCommit,
      editRowCancel: this.editRowCancel,
      scroll: this.scroll,
      scrollStart: this.scrollStart,
      scrollEnd: this.scrollEnd,
      sortChange: this.sortChange,
      sortBeforeSort: this.sortBeforeSort,
      sortAfterSort: this.sortAfterSort,
      filterChange: this.filterChange,
      filterBeforeFilter: this.filterBeforeFilter,
      filterAfterFilter: this.filterAfterFilter,
      filterExport: this.filterExport,
      filterStart: this.filterStart,
      filterEnd: this.filterEnd,
      filterError: this.filterError,
      filterClear: this.filterClear,
      focusChange: this.focusChange,
      focusIn: this.focusIn,
      focusOut: this.focusOut,
      keyDown: this.keyDown,
      keyUp: this.keyUp,
      keyPress: this.keyPress,
      columnResize: this.columnResizeEvent,
      columnMove: this.columnMove,
      columnHide: this.columnHide,
      columnShow: this.columnShow,
      columnDragStart: this.columnDragStart,
      columnDrag: this.columnDragEvent,
      columnDragEnd: this.columnDragEnd,
      columnDragCancel: this.columnDragCancel,
      headerClick: this.headerClick,
      headerDoubleClick: this.headerDoubleClick,
      headerContextMenu: this.headerContextMenu,
      headerHover: this.headerHover,
      headerSortClick: this.headerSortClick,
      headerFilterClick: this.headerFilterClick,
      headerCheckboxChange: this.headerCheckboxChange,
      renderStart: this.renderStart,
      renderEnd: this.renderEnd,
      dataLoad: this.dataLoad,
      dataChange: this.dataChange,
      loadingStart: this.loadingStart,
      loadingEnd: this.loadingEnd,
      loadingProgress: this.loadingProgress,
      undoRedoChange: this.undoRedoChange,
      gridDestroy: this.gridDestroy,
      gridError: this.gridError,
      gridWarning: this.gridWarning,
      rowInsert: this.rowInsert,
      rowDelete: this.rowDelete,
      rowMove: this.rowMove,
      copy: this.copy,
      cut: this.cut,
      paste: this.paste,
    };
  }
}
