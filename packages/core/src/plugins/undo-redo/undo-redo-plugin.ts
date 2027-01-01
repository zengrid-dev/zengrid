import { gridBatch } from '../../reactive/signal';
import type { GridPlugin, PluginDisposable } from '../../reactive/types';
import { replayArrayPatches, type UndoRedoArrayPatch } from './array-patches';
import type { GridMutationService } from '../../grid/mutation-contract.types';
import type { GridState } from '../../types';
import { UndoRedoManager } from '../../features/undo-redo';

export type { UndoRedoArrayPatch } from './array-patches';

export interface UndoRedoPluginOptions {
  maxHistorySize?: number;
  enableCommandGrouping?: boolean;
  groupingTimeWindow?: number;
  state?: GridState;
  getMutationService?: () => GridMutationService | undefined;
  isStagedMode?: () => boolean;
}

interface EngineBatchEntry {
  readonly batchId: string;
  readonly arrayPatches: readonly UndoRedoArrayPatch[];
}

/**
 * UndoRedoPlugin - Coordinates undo/redo with ZenGridEngine when a
 * GridMutationService is attached, or falls back to UndoRedoManager in
 * standalone/legacy mode without duplicating histories.
 */
export function createUndoRedoPlugin(options?: UndoRedoPluginOptions): GridPlugin {
  return {
    name: 'undoRedo',
    phase: 50,
    dependencies: ['core'],
    setup(store, api): PluginDisposable {
      store.extend('undoRedo.canUndo', false, 'undoRedo', 50);
      store.extend('undoRedo.canRedo', false, 'undoRedo', 50);

      const maxHistorySize = options?.maxHistorySize ?? 100;
      const mgr = new UndoRedoManager({
        maxHistorySize,
        enableCommandGrouping: options?.enableCommandGrouping ?? true,
        groupingTimeWindow: options?.groupingTimeWindow ?? 1000,
      });

      const engineUndoStack: EngineBatchEntry[] = [];
      const engineRedoStack: EngineBatchEntry[] = [];
      const arrayPatchesByBatch = new Map<string, readonly UndoRedoArrayPatch[]>();

      const getMutations = (): GridMutationService | undefined => options?.getMutationService?.();
      const isEngineMode = (): boolean => getMutations() !== undefined;

      function syncState(): void {
        const mutations = getMutations();
        const engineActive = mutations !== undefined;
        const canUndo = engineActive ? mutations.canUndo() : mgr.canUndo();
        const canRedo = engineActive ? mutations.canRedo() : mgr.canRedo();
        const undoCount = engineActive ? engineUndoStack.length : mgr.getUndoCount();
        const redoCount = engineActive ? engineRedoStack.length : mgr.getRedoCount();

        store.set('undoRedo.canUndo', canUndo);
        store.set('undoRedo.canRedo', canRedo);
        api.fireEvent('undo-redo:change', { canUndo, canRedo, undoCount, redoCount });
      }

      store.action(
        'undoRedo:registerEngineBatch',
        (batchId: string, arrayPatches: readonly UndoRedoArrayPatch[] = []) => {
          arrayPatchesByBatch.set(batchId, arrayPatches);
          engineUndoStack.push({ batchId, arrayPatches });
          if (engineUndoStack.length > maxHistorySize) {
            const dropped = engineUndoStack.splice(0, engineUndoStack.length - maxHistorySize);
            for (const entry of dropped) arrayPatchesByBatch.delete(entry.batchId);
          }
          engineRedoStack.length = 0;
          syncState();
        },
        'undoRedo'
      );

      function replay(direction: 'undo' | 'redo'): void {
        const mutations = getMutations();
        if (!mutations) {
          mgr[direction]();
          syncState();
          return;
        }
        const from = direction === 'undo' ? engineUndoStack : engineRedoStack;
        const to = direction === 'undo' ? engineRedoStack : engineUndoStack;
        // Publish the engine change only when the caller array has also been
        // restored. Removing an overlay makes the underlying row visible again.
        gridBatch(() => {
          const result = mutations[direction]();
          if (!result || result.applied === 0 || result.conflicts.length > 0) return;
          const patches = arrayPatchesByBatch.get(result.batchId);
          const idx = from.findIndex((entry) => entry.batchId === result.batchId);
          if (idx >= 0) to.push(...from.splice(idx, 1));
          if (patches?.length && options?.state?.data && !options.isStagedMode?.()) {
            replayArrayPatches(options.state.data, mutations.coords, patches, direction);
          }
          if (store.hasAction('rendering:refresh')) store.exec('rendering:refresh');
        });
        syncState();
      }

      store.action('undoRedo:undo', () => replay('undo'), 'undoRedo');
      store.action('undoRedo:redo', () => replay('redo'), 'undoRedo');

      store.action(
        'undoRedo:recordCellEdit',
        (
          row: number,
          col: number,
          oldValue: any,
          newValue: any,
          setValue: (row: number, col: number, value: any) => void
        ) => {
          // Never duplicate history when engine owns mutations.
          if (isEngineMode()) return;
          mgr.recordCellEdit(row, col, oldValue, newValue, setValue);
          syncState();
        },
        'undoRedo'
      );

      store.action(
        'undoRedo:clear',
        () => {
          engineUndoStack.length = 0;
          engineRedoStack.length = 0;
          arrayPatchesByBatch.clear();
          mgr.clear();
          syncState();
        },
        'undoRedo'
      );

      api.register('undoRedo', {
        capture: () => ({ undo: engineUndoStack.slice(), redo: engineRedoStack.slice() }),
        resume: ({ undo, redo }: { undo: EngineBatchEntry[]; redo: EngineBatchEntry[] }) => {
          for (const entry of undo) engineUndoStack.push(entry);
          for (const entry of redo) engineRedoStack.push(entry);
          for (const entry of [...undo, ...redo]) arrayPatchesByBatch.set(entry.batchId, entry.arrayPatches);
          syncState();
        },
        undo: () => store.exec('undoRedo:undo'),
        redo: () => store.exec('undoRedo:redo'),
        recordCellEdit: (
          row: number,
          col: number,
          oldValue: any,
          newValue: any,
          setValue: (r: number, c: number, v: any) => void
        ) => store.exec('undoRedo:recordCellEdit', row, col, oldValue, newValue, setValue),
        registerEngineBatch: (batchId: string, arrayPatches?: readonly UndoRedoArrayPatch[]) =>
          store.exec('undoRedo:registerEngineBatch', batchId, arrayPatches),
        clear: () => store.exec('undoRedo:clear'),
        canUndo: () => store.get('undoRedo.canUndo'),
        canRedo: () => store.get('undoRedo.canRedo'),
        getUndoCount: () => (isEngineMode() ? engineUndoStack.length : mgr.getUndoCount()),
        getRedoCount: () => (isEngineMode() ? engineRedoStack.length : mgr.getRedoCount()),
      });

      return {
        teardown: [
          () => {
            engineUndoStack.length = 0;
            engineRedoStack.length = 0;
            arrayPatchesByBatch.clear();
            mgr.destroy();
          },
        ],
      };
    },
  };
}
