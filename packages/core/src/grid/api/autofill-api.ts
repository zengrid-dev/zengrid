import type { SequencePattern } from '@zengrid/shared';
import type { DataAccessor } from '../../data/data-accessor';
import {
  AutofillManager,
  type AutofillApplyResult,
  type AutofillDirection,
  type AutofillGridApplyOptions,
  type AutofillPreview,
} from '../../features/autofill';
import type { SlimGridContext } from '../grid-context';

export type GridAutofillApplyOptions = Pick<
  AutofillGridApplyOptions,
  'targets' | 'actor'
> & {
  /** Override staged mode; defaults to `options.dataMode === 'backend'`. */
  staged?: boolean;
};

/**
 * Programmatic autofill wired to the grid's `GridMutationService`, coordinate
 * maps, staged vs legacy mode, and undo/redo history (`origin: 'autofill'`).
 */
export interface AutofillApi {
  fillRange(sourceValues: any[], targetLength: number, direction?: AutofillDirection): any[];
  previewFill(sourceValues: any[], targetLength: number): AutofillPreview;
  detectPattern(sourceValues: any[]): SequencePattern;
  hasPattern(sourceValues: any[], minConfidence?: number): boolean;
  getPatternDescription(sourceValues: any[]): string;
  fillWithPattern(sourceValues: any[], targetLength: number, pattern: SequencePattern): any[];
  applyToGrid(opts: GridAutofillApplyOptions): AutofillApplyResult;
}

export function createAutofillApi(
  ctx: SlimGridContext,
  getDataAccessor: () => DataAccessor | null
): AutofillApi {
  const manager = new AutofillManager();

  const mapViewColToData = (viewCol: number): number => {
    const getModel = ctx.gridApi.getMethod('column', 'getModel');
    const model = getModel ? getModel() : null;
    if (!model) return viewCol;
    const ordered = model.getVisibleColumnsInOrder();
    return ordered?.[viewCol]?.dataIndex ?? viewCol;
  };

  return {
    fillRange: (sourceValues, targetLength, direction) =>
      manager.fillRange(sourceValues, targetLength, direction),
    previewFill: (sourceValues, targetLength) => manager.previewFill(sourceValues, targetLength),
    detectPattern: (sourceValues) => manager.detectPattern(sourceValues),
    hasPattern: (sourceValues, minConfidence) => manager.hasPattern(sourceValues, minConfidence),
    getPatternDescription: (sourceValues) => manager.getPatternDescription(sourceValues),
    fillWithPattern: (sourceValues, targetLength, pattern) =>
      manager.fillWithPattern(sourceValues, targetLength, pattern),
    applyToGrid(opts: GridAutofillApplyOptions): AutofillApplyResult {
      const options = ctx.optionsManager.getOptions();
      const staged = opts.staged ?? options.dataMode === 'backend';
      const mutations = ctx.engineBridge?.mutations;
      const result = manager.applyToGrid({
        targets: opts.targets,
        columns: options.columns,
        data: ctx.state.data,
        getValue: (sourceRow, dataCol) => getDataAccessor()?.getValue(sourceRow, dataCol),
        mapViewRowToSource: mutations
          ? (viewRow) => mutations.coords.viewToSourceRow(viewRow)
          : undefined,
        mapViewColToData,
        mutations,
        staged,
        actor: opts.actor,
        onBatch: (batchId, arrayPatches) => {
          if (ctx.store.hasAction('undoRedo:registerEngineBatch')) {
            ctx.store.exec('undoRedo:registerEngineBatch', batchId, arrayPatches);
          }
        },
      });
      if (result.appliedCount > 0 && ctx.store.hasAction('rendering:refresh')) {
        ctx.store.exec('rendering:refresh');
      }
      return result;
    },
  };
}
