import type { RenderingRuntime } from './runtime';

export function createRenderCallbacks(rt: RenderingRuntime) {
  const {
    store,
    opts: { getColumnModel, getDataAccessor, options, state, getSelectionChecker },
  } = rt;
  function mapRowToDataIndex(row: number): number | undefined {
    // getUnphased: rows.viewIndices is a phase-Infinity computed, but rendering
    // runs at phase 30 (and can be driven synchronously from the phase-30 sync
    // effect). A phased read here would trip checkPhase and abort the render.
    const viewIndices = store.getUnphased('rows.viewIndices') as number[] | undefined;
    if (viewIndices && viewIndices.length > 0) return viewIndices[row];
    const rawCount = store.getUnphased('rows.count') as number | undefined;
    if (!rawCount && (getDataAccessor()?.rowCount ?? 0) > 0) return row;
    if (viewIndices) return viewIndices[row];
    return row;
  }

  function createPositionerCallbacks() {
    const callbacks = {
      getData: (row: number, col: number) => {
        const mappedRow = mapRowToDataIndex(row);
        if (mappedRow === undefined || mappedRow < 0) return undefined;
        const columnModel = getColumnModel();
        const orderedColumns = columnModel?.getVisibleColumnsInOrder();
        const colState = orderedColumns?.[col];
        const dataCol = colState ? colState.dataIndex : col;

        const accessor = getDataAccessor();
        if (accessor?.getDisplayValue) return accessor.getDisplayValue(mappedRow, dataCol);
        const getter = colState?.definition?.valueGetter;
        if (!getter) return accessor?.getValue(mappedRow, dataCol);
        return getter({
          row: mappedRow,
          field: colState.field,
          data: state.data[mappedRow],
          getValue: (field: string) => accessor?.getValue(mappedRow, field),
        });
      },
      getRowData: (row: number) => {
        const mappedRow = mapRowToDataIndex(row);
        if (mappedRow === undefined || mappedRow < 0) return undefined;
        return state.data[mappedRow];
      },
      getDefinition: (col: number) => {
        const columnModel = getColumnModel();
        if (columnModel) {
          const orderedColumns = columnModel.getVisibleColumnsInOrder();
          if (orderedColumns && orderedColumns[col]) {
            return orderedColumns[col].definition;
          }
        }
        return options.columns?.[col];
      },
      isSelected: (row: number, col: number) => {
        const checker = getSelectionChecker();
        if (!checker) return false;
        // Selection ranges are stored in source (data) row indices, so map
        // the rendered view row back before querying.
        const dataRow = mapRowToDataIndex(row);
        if (dataRow === undefined || dataRow < 0) return false;
        return checker(dataRow, col);
      },
      isActive: (row: number, col: number) =>
        state.activeCell?.row === row && state.activeCell?.col === col,
      isEditing: (row: number, col: number) =>
        state.editingCell?.row === row && state.editingCell?.col === col,
    };
    const defaults = new WeakMap<object, object>();
    return {
      ...callbacks,
      getColumn(col: number) {
        const def = callbacks.getDefinition(col);
        if (!def || def.overflow || !options.cellOverflow) return def;
        if (!defaults.has(def)) defaults.set(def, { ...def, overflow: options.cellOverflow });
        return defaults.get(def);
      },
    };
  }

  // Recompute which rows are pinned (changes only on data/view/pin edits).
  function computePinLayout(): void {
    if (!rt.pinnedRenderer || !rt.scroller || !options.pinProvider) return;
    const layout = options.pinProvider.getPinned({
      rowCount: rt.scroller.rowCount,
      getSourceIndex: mapRowToDataIndex,
      getRowId: (row: number) => {
        const index = mapRowToDataIndex(row);
        if (index === undefined) return;
        const data = state.data[index];
        return data && options.getRowId ? options.getRowId(data, index) : index;
      },
    });
    rt.pinnedRenderer.setLayout(layout.top, layout.bottom, layout.topData, layout.bottomData);
  }

  // Redraw the band cells for the current visible columns and sync horizontal scroll.
  function renderPinned(): void {
    if (!rt.pinnedRenderer || !rt.scroller) return;
    const range = rt.scroller.calculateVisibleRange(
      state.scrollPosition.top,
      state.scrollPosition.left
    );
    rt.pinnedRenderer.render(range, state.scrollPosition.left);
  }

  return { computePinLayout, renderPinned, createPositionerCallbacks };
}
