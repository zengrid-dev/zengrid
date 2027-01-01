import { prepareRowWrite } from '../../data/data-accessor/row-snapshot';
import { canCommitDraft } from './array-writes';
import { encodeRowKey } from '@zengrid/engine';
import type { CellRef, ColumnDef, GridOptions, GridState } from '../../types';
import type { GridStore } from '../../reactive/types';
import type { EditingPluginOptions } from './editing-plugin';
import {
  collectCellWrites,
  copyEditRow,
  toEngineMutations,
  type CollectedCellWrite,
} from './cell-write-collector';
import { commitBatch } from './commit-batch';
import type { CellWriteMode } from './apply-cell-write';

interface Edit {
  col: number;
  value: unknown;
}

/** Keep the identity captured at open separate from the viewport used to position the editor. */
export function createEditSession(
  store: GridStore,
  opts: EditingPluginOptions,
  options: GridOptions,
  state: GridState
) {
  const mutations = opts.getMutationService?.();
  const coords = mutations?.coords;
  function capture(view: number) {
    const source =
      coords?.viewToSourceRow(view) ??
      (store.get('rows.viewIndices') as number[] | undefined)?.[view] ??
      view;
    const rowId = coords?.resolveRowId(source);
    const visible = opts.getColumnModel?.()?.getVisibleColumnsInOrder();
    return { source, rowId, raw: state.data[source], columns: options.columns, visible };
  }
  let active: ReturnType<typeof capture> | undefined;

  function sourceRow(row: number): number | undefined {
    if (!active) return capture(row).source;
    if (!coords) return active.source;
    if (active.rowId == null) return;
    if (active.raw !== undefined && !options.getRowId) {
      return state.data[active.source] === active.raw ? active.source : undefined;
    }
    const here = coords.resolveRowId(active.source);
    if (here !== null && encodeRowKey(here) === encodeRowKey(active.rowId)) return active.source;
    const moved = coords.resolveSourceRowById(active.rowId);
    if (moved === undefined) return;
    const id = coords.resolveRowId(moved);
    return id !== null && encodeRowKey(id) === encodeRowKey(active.rowId) ? moved : undefined;
  }

  function columnIndex(col: number): number {
    const index = active?.visible?.[col]?.dataIndex ?? col;
    if (!active || active.columns === options.columns) return index;
    const field = active.columns?.[index]?.field;
    if (field === undefined) return -1;
    return options.columns?.findIndex((c) => c.field === field) ?? -1;
  }

  function sourceCell(cell: CellRef): CellRef {
    return { row: sourceRow(cell.row) ?? active?.source ?? cell.row, col: columnIndex(cell.col) };
  }

  function column(col: number): ColumnDef | undefined {
    return options.columns?.[columnIndex(col)];
  }

  function canEdit(col: number): boolean {
    const index = columnIndex(col);
    return (
      index >= 0 &&
      coords?.columnBindings?.slot(index) !== null &&
      options.columns?.[index]?.editable !== false
    );
  }

  function displayedRow(row: number): number | null {
    const source = sourceRow(row);
    if (source === undefined) return null;
    const view = store.getUnphased('rows.viewIndices') as number[] | undefined;
    if (!view || view[row] === source || (!view.length && !state.data.length)) return row;
    const index = coords?.sourceToViewRow(source) ?? view.indexOf(source);
    return index < 0 ? null : index;
  }

  function displayed(row: number, col: number): CellRef | null {
    const currentRow = displayedRow(row);
    const byData = store.getUnphased('column.viewByData') as Map<number, number> | undefined;
    const currentCol = byData ? byData.get(columnIndex(col)) : col;
    if (currentRow === null || currentCol === undefined) return null;
    return { row: currentRow, col: currentCol };
  }

  function element(row: number, col: number): HTMLElement | null {
    const cell = displayed(row, col);
    if (!cell) return null;
    return opts.container!.querySelector(
      `.zg-cell[data-row="${cell.row}"][data-col="${cell.col}"]`
    );
  }

  function write(row: number, edits: readonly Edit[]): CellWriteMode[] {
    const source = sourceRow(row);
    const modes: CellWriteMode[] = edits.map(() => 'skip');
    if (source === undefined || !edits.length) return modes;
    const rowId = coords?.resolveRowId(source);
    if (mutations && rowId == null) return modes;
    const staged = opts.isStagedMode?.() ?? options.dataMode === 'backend';
    if (!active && !staged) prepareRowWrite(state.data, source);
    const target = state.data[source];
    const draft =
      edits.length > 1 && Array.isArray(target)
        ? copyEditRow(target, coords?.columnBindings?.storedSlots)
        : target;
    const writes = new Map<number, CollectedCellWrite>();
    for (let i = 0; i < edits.length; i++) {
      const { col, value } = edits[i];
      const dataCol = columnIndex(col);
      const def = column(col);
      if (!canEdit(col)) continue;
      const oldValue = opts.getDataAccessor?.()?.getValue(source, dataCol);
      const result = collectCellWrites({
        rowData: draft,
        dataCol,
        column: def,
        value,
        columns: options.columns,
        oldValue,
        sourceRow: source,
        staged: staged && draft === target,
        bindings: coords?.columnBindings,
        resolveField: coords ? (c) => coords.resolveField(c) : undefined,
      });
      modes[i] = result.mode;
      if (result.mode === 'skip') continue;
      if (draft !== target) result.commitToArray();
      for (const change of result.writes) {
        const prev = writes.get(change.dataCol);
        writes.set(change.dataCol, prev ? { ...change, oldValue: prev.oldValue } : change);
      }
    }
    if (!writes.size) return modes;
    const changes = Array.from(writes.values());
    if (!staged && !canCommitDraft(target, draft, changes)) return modes.fill('skip');
    const batch = mutations
      ? toEngineMutations(changes, source, rowId ?? null, mutations)
      : undefined;
    const commit = () => {
      for (const w of changes) target[w.slot ?? w.dataCol] = w.newValue;
    };
    const success = commitBatch(
      mutations,
      batch?.engineMutations ?? [],
      { origin: 'human', actor: opts.actor ?? 'user' },
      !staged && Array.isArray(target) ? [commit] : [],
      batch?.arrayPatches ?? [],
      (id, patches) => {
        if (store.hasAction('undoRedo:registerEngineBatch')) {
          store.exec('undoRedo:registerEngineBatch', id, patches);
        }
      }
    );
    if (success === false) return modes.fill('skip');
    if (edits.length > 1 || modes.includes('refresh')) store.exec('rendering:refresh');
    else if (!mutations) store.exec('rendering:updateCells', [{ row, col: edits[0].col }]);
    return modes;
  }
  return {
    begin(row: number) {
      active = capture(row);
      prepareRowWrite(state.data, active.source);
      active.raw = state.data[active.source];
    },
    end() {
      active = undefined;
    },
    displayed,
    displayedRow,
    sourceCell,
    canEdit,
    getColumn: column,
    getCellElement: element,
    getRowData(row: number) {
      const source = sourceRow(row);
      return source === undefined ? undefined : state.data[source];
    },
    getValue(row: number, col: number) {
      const source = sourceRow(row);
      return source === undefined
        ? undefined
        : opts.getDataAccessor?.()?.getValue(source, columnIndex(col));
    },
    setValue: (row: number, col: number, value: unknown) => write(row, [{ col, value }])[0],
    setValues: write,
  };
}
