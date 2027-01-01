/**
 * Autofill Manager using Pattern Detection
 *
 * Provides Excel-like smart autofill functionality and typed batch routing
 * through GridMutationService (`origin: 'autofill'`).
 */

import {
  detectSequence,
  autofill as autofillSequence,
  type SequencePattern,
} from '@zengrid/shared';
import type { ColumnDef } from '../../types';
import type { GridCellMutation, GridMutationService } from '../../grid/mutation-contract.types';
import { commitBatch } from '../../plugins/editing/commit-batch';
import { collectCellWrites, toEngineMutations } from '../../plugins/editing/cell-write-collector';
import type { UndoRedoArrayPatch } from '../../plugins/undo-redo/undo-redo-plugin';

export type AutofillDirection = 'horizontal' | 'vertical' | 'up' | 'down' | 'left' | 'right';

export interface AutofillPreview {
  values: any[];
  pattern: string;
  confidence: number;
  patternType: string;
}

export interface AutofillGridApplyOptions {
  /** Target view-space cells to fill (in fill order). */
  targets: ReadonlyArray<{ viewRow: number; viewCol: number; value: unknown }>;
  columns?: readonly ColumnDef[];
  data?: unknown[];
  getValue?: (sourceRow: number, dataCol: number) => unknown;
  mapViewRowToSource?: (viewRow: number) => number;
  mapViewColToData?: (viewCol: number) => number;
  mutations?: GridMutationService;
  staged?: boolean;
  actor?: string;
  onBatch?: (batchId: string, arrayPatches: readonly UndoRedoArrayPatch[]) => void;
}

export interface AutofillApplyResult {
  readonly batchId: string | null;
  readonly appliedCount: number;
  readonly skippedCount: number;
}

export class AutofillManager {
  fillRange(
    sourceValues: any[],
    targetLength: number,
    direction: AutofillDirection = 'vertical'
  ): any[] {
    if (sourceValues.length === 0 || targetLength <= 0) return [];
    const reversed = direction === 'up' || direction === 'left';
    const input = reversed ? [...sourceValues].reverse() : sourceValues;
    const filled = autofillSequence(input, targetLength);
    return reversed ? filled.reverse() : filled;
  }

  previewFill(sourceValues: any[], targetLength: number): AutofillPreview {
    const pattern = detectSequence(sourceValues);
    const values = autofillSequence(sourceValues, targetLength);

    return {
      values,
      pattern: this.patternToString(pattern),
      confidence: pattern.confidence,
      patternType: pattern.type,
    };
  }

  detectPattern(sourceValues: any[]): SequencePattern {
    return detectSequence(sourceValues);
  }

  hasPattern(sourceValues: any[], minConfidence: number = 0.7): boolean {
    const pattern = detectSequence(sourceValues);
    return pattern.confidence >= minConfidence && pattern.type !== 'none';
  }

  getPatternDescription(sourceValues: any[]): string {
    return this.patternToString(detectSequence(sourceValues));
  }

  fillWithPattern(sourceValues: any[], targetLength: number, pattern: SequencePattern): any[] {
    if (sourceValues.length === 0 || targetLength <= 0) return [];
    if (targetLength <= sourceValues.length) {
      return sourceValues.slice(0, targetLength);
    }

    const result = [...sourceValues];
    const last = result[result.length - 1];

    switch (pattern.type) {
      case 'arithmetic': {
        const step = pattern.step ?? 0;
        if (typeof last === 'number' && Number.isFinite(last) && Number.isFinite(step)) {
          for (let i = result.length; i < targetLength; i++) {
            result.push(result[i - 1] + step);
          }
          return result;
        }
        return autofillSequence(sourceValues, targetLength);
      }

      case 'geometric': {
        const ratio = pattern.ratio ?? 1;
        if (typeof last === 'number' && Number.isFinite(last) && Number.isFinite(ratio)) {
          for (let i = result.length; i < targetLength; i++) {
            const next = result[i - 1] * ratio;
            result.push(Number.isFinite(next) ? next : last);
          }
          return result;
        }
        return autofillSequence(sourceValues, targetLength);
      }

      case 'constant': {
        for (let i = result.length; i < targetLength; i++) {
          result.push(last);
        }
        return result;
      }

      case 'text':
        return autofillSequence(sourceValues, targetLength);

      case 'none':
      default: {
        for (let i = result.length; i < targetLength; i++) {
          result.push(sourceValues[i % sourceValues.length]);
        }
        return result;
      }
    }
  }

  /**
   * Apply autofill target writes through the shared cell write pipeline as a
   * single `origin: 'autofill'` batch (respecting editable, parser, validator,
   * valueSetter veto/siblings, and staged mode immutability).
   */
  applyToGrid(opts: AutofillGridApplyOptions): AutofillApplyResult {
    const {
      targets,
      columns,
      data,
      getValue,
      mapViewRowToSource,
      mapViewColToData,
      mutations,
      staged = false,
      actor = 'user',
      onBatch,
    } = opts;

    const engineMutations: GridCellMutation[] = [];
    const arrayPatches: UndoRedoArrayPatch[] = [];
    const arrayCommits: Array<() => void> = [];
    let appliedCount = 0;
    let skippedCount = 0;

    for (const t of targets) {
      const sourceRow = mapViewRowToSource
        ? mapViewRowToSource(t.viewRow)
        : mutations
          ? mutations.coords.viewToSourceRow(t.viewRow)
          : t.viewRow;
      const dataCol = mapViewColToData ? mapViewColToData(t.viewCol) : t.viewCol;
      const column = columns?.[dataCol];
      if (column?.editable === false || mutations?.coords.columnBindings?.slot(dataCol) === null) {
        skippedCount++;
        continue;
      }

      const rowData = data?.[sourceRow];
      const oldValue = getValue
        ? getValue(sourceRow, dataCol)
        : Array.isArray(rowData)
          ? rowData[dataCol]
          : undefined;

      let parsedValue = t.value;
      if (column?.valueParser) {
        parsedValue = column.valueParser({
          row: sourceRow,
          field: column.field,
          newValue: t.value,
          oldValue,
          data: rowData,
        });
      }

      if (column?.validator) {
        const valid = column.validator({
          value: parsedValue,
          oldValue,
          row: sourceRow,
          col: dataCol,
          field: column.field,
          data: rowData,
        });
        if (
          valid === false ||
          typeof valid === 'string' ||
          (typeof valid === 'object' && valid !== null && valid.valid === false)
        ) {
          skippedCount++;
          continue;
        }
      }

      const res = collectCellWrites({
        rowData, dataCol,
        column,
        value: parsedValue,
        columns,
        oldValue,
        sourceRow,
        staged,
        bindings: mutations?.coords.columnBindings,
        resolveField: mutations ? (c) => mutations.coords.resolveField(c) : undefined,
      });
      if (res.mode === 'skip') {
        skippedCount++;
        continue;
      }

      if (mutations) {
        const rowId = mutations.coords.resolveRowId(sourceRow, 'source');
        if (rowId !== null) {
          const converted = toEngineMutations(res.writes, sourceRow, rowId, mutations);
          engineMutations.push(...converted.engineMutations);
          arrayPatches.push(...converted.arrayPatches);
        }
      }

      if (!staged) arrayCommits.push(res.commitToArray);
      appliedCount++;
    }

    const batchId = commitBatch(mutations, engineMutations, { origin: 'autofill', actor },
      arrayCommits, arrayPatches, onBatch);
    if (batchId === false) {
      return { batchId: null, appliedCount: 0, skippedCount: skippedCount + appliedCount };
    }
    return { batchId, appliedCount, skippedCount };
  }

  private patternToString(pattern: SequencePattern): string {
    switch (pattern.type) {
      case 'arithmetic':
        if (pattern.step === 1) return 'Linear sequence (+1)';
        if (pattern.step === -1) return 'Linear sequence (-1)';
        if (pattern.step !== undefined) {
          return `Linear sequence (${pattern.step > 0 ? '+' : ''}${pattern.step})`;
        }
        return 'Linear sequence';
      case 'geometric':
        return `Geometric sequence (×${pattern.ratio})`;
      case 'text':
        return `Text pattern: ${pattern.template}`;
      case 'constant':
        return 'Repeat value';
      case 'none':
        return 'No pattern detected';
      default:
        return 'Unknown pattern';
    }
  }
}
