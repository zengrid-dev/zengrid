import type {
  GridCellMutation,
  GridMutationService,
  GridMutationMeta,
} from '../../grid/mutation-contract.types';
import { gridBatch } from '../../reactive/signal';
import type { UndoRedoArrayPatch } from '../undo-redo/undo-redo-plugin';

/** Snapshot the engine base first. Publish effects only after the caller's arrays agree. */
export function commitBatch(
  mutations: GridMutationService | undefined,
  changes: readonly GridCellMutation[],
  meta: GridMutationMeta,
  commits: readonly (() => void)[],
  patches: readonly UndoRedoArrayPatch[],
  onBatch?: (batchId: string, patches: readonly UndoRedoArrayPatch[]) => void
): string | null | false {
  let batchId: string | null | false = null;
  gridBatch(() => {
    if (mutations && changes.length) {
      const result = mutations.propose(changes, meta);
      if (!result.staged) {
        batchId = false;
        return;
      }
      batchId = result.batchId;
    }
    for (const commit of commits) commit();
    if (typeof batchId === 'string') onBatch?.(batchId, commits.length ? patches : []);
  });
  return batchId;
}
