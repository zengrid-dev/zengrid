import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import type { CellRange, CellRef, GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import { ClipboardManager } from '../../features/copy-paste/clipboard-manager';
import type { GridMutationService } from '../../grid/mutation-contract.types';
import { createClipboardBatch } from './apply-batch';
import { isEditableTarget } from '../keyboard/keyboard-nav-utils';

export interface ClipboardPluginOptions {
  options?: GridOptions;
  state?: GridState;
  container?: HTMLElement;
  events?: EventEmitter<GridEvents>;
  getColumnModel?: () => any;
  getDataAccessor?: () => any;
  getMutationService?: () => GridMutationService | undefined;
  isStagedMode?: () => boolean;
  actor?: string;
}

/**
 * Coalesce sorted view rows sharing the same column span into contiguous
 * CellRange runs (avoids emitting 100k+ single-row objects on Ctrl+A).
 */
function coalesceViewRuns(viewRows: number[], startCol: number, endCol: number): CellRange[] {
  if (viewRows.length === 0) return [];
  viewRows.sort((a, b) => a - b);
  const runs: CellRange[] = [];
  let runStart = viewRows[0];
  let runEnd = viewRows[0];
  for (let i = 1; i < viewRows.length; i++) {
    const r = viewRows[i];
    if (r === runEnd + 1) {
      runEnd = r;
    } else if (r > runEnd) {
      runs.push({ startRow: runStart, startCol, endRow: runEnd, endCol });
      runStart = r;
      runEnd = r;
    }
  }
  runs.push({ startRow: runStart, startCol, endRow: runEnd, endCol });
  return runs;
}

/**
 * ClipboardPlugin - Wires copy/cut/paste (Ctrl/Cmd+C/X/V) through the shared
 * edit/mutation pipeline with one batch per gesture and accurate view↔source mapping.
 */
export function createClipboardPlugin(pluginOpts?: ClipboardPluginOptions): GridPlugin {
  return {
    name: 'clipboard',
    phase: 47,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      const domCleanups: Array<() => void> = [];
      let manager: ClipboardManager | null = null;
      const { applyBatch, mapDataRowToViewRow, mapViewRowToDataRow, mapViewColToDataCol } =
        createClipboardBatch(store, pluginOpts);
      function getManager(): ClipboardManager {
        if (manager) return manager;
        manager = new ClipboardManager({
          events: pluginOpts?.events,
          toSourceCell: (row, col) => ({
            row: mapViewRowToDataRow(row),
            col: mapViewColToDataCol(col),
          }),
          getValue: (row, col) => {
            const dataRow = mapViewRowToDataRow(row);
            const dataCol = mapViewColToDataCol(col);
            return pluginOpts?.getDataAccessor?.()?.getValue(dataRow, dataCol);
          },
          setValue: (row, col, value) => applyBatch([{ row, col, value }], 'paste'),
          setBatch: applyBatch,
          getRowCount: () => {
            const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
            if (viewIndices) return viewIndices.length;
            return pluginOpts?.state?.data?.length ?? 0;
          },
          getColumnCount: () => {
            const columnModel = pluginOpts?.getColumnModel?.();
            const ordered = columnModel?.getVisibleColumnsInOrder?.();
            return ordered?.length ?? pluginOpts?.options?.columns?.length ?? 0;
          },
        });
        return manager;
      }

      function currentRanges(): CellRange[] {
        const ranges = store.get('selection.ranges') as CellRange[] | undefined;
        if (ranges && ranges.length > 0) {
          const viewIndices = store.get('rows.viewIndices') as number[] | undefined;
          if (!viewIndices) return ranges;
          const viewRanges: CellRange[] = [];
          for (const r of ranges) {
            const mappedRows: number[] = [];
            for (let dataRow = r.startRow; dataRow <= r.endRow; dataRow++) {
              const viewRow = mapDataRowToViewRow(dataRow);
              if (viewRow >= 0) mappedRows.push(viewRow);
            }
            viewRanges.push(...coalesceViewRuns(mappedRows, r.startCol, r.endCol));
          }
          return viewRanges;
        }
        const active =
          (store.get('selection.active') as CellRef | null) ?? pluginOpts?.state?.activeCell;
        if (active) {
          return [
            { startRow: active.row, startCol: active.col, endRow: active.row, endCol: active.col },
          ];
        }
        return [];
      }

      function pasteTarget(): CellRef | null {
        const active =
          (store.get('selection.active') as CellRef | null) ?? pluginOpts?.state?.activeCell;
        if (active) return active;
        const ranges = store.get('selection.ranges') as CellRange[] | undefined;
        if (ranges && ranges.length > 0) {
          const viewRow = mapDataRowToViewRow(ranges[0].startRow);
          if (viewRow < 0) return null;
          return { row: viewRow, col: ranges[0].startCol };
        }
        return null;
      }

      const handleKeyDown = (event: KeyboardEvent): void => {
        const state = pluginOpts?.state;
        if (!state || state.editingCell) return;
        if (!(event.ctrlKey || event.metaKey)) return;
        if (isEditableTarget(event.target)) return;

        const key = event.key.toLowerCase();
        if (key === 'c') {
          const ranges = currentRanges();
          if (ranges.length === 0) return;
          event.preventDefault();
          void getManager().copy(ranges);
        } else if (key === 'x') {
          const ranges = currentRanges();
          if (ranges.length === 0) return;
          event.preventDefault();
          void getManager().cut(ranges);
        } else if (key === 'v') {
          const target = pasteTarget();
          if (!target) return;
          event.preventDefault();
          void getManager().paste(target.row, target.col);
        }
      };

      store.action(
        'clipboard:setup',
        () => {
          const container = pluginOpts?.container;
          if (!container) return;
          container.addEventListener('keydown', handleKeyDown);
          domCleanups.push(() => container.removeEventListener('keydown', handleKeyDown));
        },
        'clipboard'
      );

      api.register('clipboard', {
        copy: () => getManager().copy(currentRanges()),
        cut: () => getManager().cut(currentRanges()),
        paste: () => {
          const target = pasteTarget();
          return target ? getManager().paste(target.row, target.col) : Promise.resolve();
        },
      });

      return { teardown: [() => domCleanups.forEach((fn) => fn())] };
    },
  };
}
