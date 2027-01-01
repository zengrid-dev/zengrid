import type { SparseDataPlane } from '../data/sparse-data-plane';
import type { PatchOverlay } from '../patch/patch-overlay';
import type { Patch, PatchProposal } from '../patch/patch-types';
import { evaluateFilterAst } from '../rules/rule-evaluator';
import type { ValidationRuleIR } from '../rules/rule-types';
import type { SchemaRegistry } from '../schema/schema-registry';
import { encodePatchCellKey, encodeRowKey, isForbiddenKey, type DataRow, type ValidationIssue } from '../types';
import type { TransactionEntry, TransactionMeta } from './tx-types';

export interface StagedBatch {
  readonly patches: Patch[];
  readonly entries: TransactionEntry[];
  readonly issues: ValidationIssue[];
  readonly invalid: number;
}

function validateCell(
  schema: SchemaRegistry | null,
  rules: readonly ValidationRuleIR[],
  field: string,
  value: unknown,
  row: Record<string, unknown>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (schema) {
    if (schema.getColumn(field)?.readonly) {
      issues.push({ code: 'READONLY', field, message: `Field "${field}" is read-only`, severity: 'error' });
    }
    issues.push(...schema.validateValue(field, value, row));
  }
  for (const rule of rules) {
    if (rule.field && rule.field !== field) continue;
    if (!evaluateFilterAst(rule.condition, row)) {
      issues.push({ code: rule.id, field, message: rule.message, severity: rule.severity, ruleId: rule.id });
    }
  }
  return issues;
}

/**
 * Pure staging phase for TransactionLog.propose().
 * Resolves canonical fields, validates against final effective staged rows
 * (base + prior non-rejected overlay patches + batch proposals), and preserves
 * original baseValue/baseVersion on evicted re-edits without side effects.
 */
export function stageProposalBatch<TRow extends DataRow>(
  dataPlane: SparseDataPlane<TRow>,
  overlay: PatchOverlay,
  schema: SchemaRegistry | null,
  rules: readonly ValidationRuleIR[],
  proposals: readonly PatchProposal[],
  meta: TransactionMeta,
  batchId: string,
  timestamp: number
): StagedBatch {
  const resolved = proposals.map((prop) => {
    if (isForbiddenKey(prop.field)) throw new TypeError(`TransactionLog.propose: forbidden field "${prop.field}"`);
    const field = schema ? schema.resolveField(prop.field).canonicalField : prop.field;
    return { prop, field, rowKey: encodeRowKey(prop.rowId) };
  });

  const effectiveRows = new Map<string, Record<string, unknown>>();
  for (const { field, rowKey, prop } of resolved) {
    let row = effectiveRows.get(rowKey);
    if (!row) {
      const record = dataPlane.getRecordByKey(rowKey);
      row = { ...(record?.data ?? {}) };
      for (const p of overlay.getRowPatchesByKey(rowKey)) {
        if (p.status !== 'rejected') row[p.field] = p.proposedValue;
      }
      effectiveRows.set(rowKey, row);
    }
    row[field] = prop.proposedValue;
  }

  const staged = new Map<string, Patch>();
  const patches: Patch[] = [];
  const entries: TransactionEntry[] = [];
  const issues: ValidationIssue[] = [];
  let invalid = 0;

  for (const { prop, field, rowKey } of resolved) {
    const record = dataPlane.getRecordByKey(rowKey);
    const ck = encodePatchCellKey(rowKey, field);
    const prevPatch = staged.get(ck) ?? overlay.getByKeys(rowKey, field) ?? null;
    const baseValue = prop.baseValue !== undefined
      ? prop.baseValue
      : prevPatch
        ? (prevPatch.status === 'committed' ? (record?.data[field] ?? prevPatch.proposedValue) : prevPatch.baseValue)
        : record?.data[field];
    const baseVersion = prop.baseVersion ?? record?.version ?? dataPlane.getVersionByKey(rowKey) ?? prevPatch?.baseVersion;
    const rowSnapshot: Record<string, unknown> = { ...effectiveRows.get(rowKey)!, [field]: prop.proposedValue };
    const cellIssues = validateCell(schema, rules, field, prop.proposedValue, rowSnapshot);
    const hasError = cellIssues.some((i) => i.severity === 'error');
    if (hasError) invalid++;
    issues.push(...cellIssues);

    const patch: Patch = {
      rowId: prop.rowId, rowKey, field, baseValue, proposedValue: prop.proposedValue,
      origin: meta.origin, actor: meta.actor,
      ...(prop.reason ?? meta.reason ? { reason: prop.reason ?? meta.reason } : {}),
      ...(prop.confidence !== undefined ? { confidence: prop.confidence } : {}),
      status: hasError ? 'error' : meta.autoAccept ? 'accepted' : 'pending',
      ...(baseVersion !== undefined ? { baseVersion } : {}),
      batchId,
      ...(cellIssues.length > 0 ? { errors: cellIssues } : {}),
      timestamp,
      ...(meta.provenance ? { meta: { ...meta.provenance } } : {}),
    };
    staged.set(ck, patch);
    patches.push(patch);
    entries.push({
      rowId: prop.rowId, rowKey, field,
      previousValue: prevPatch ? prevPatch.proposedValue : baseValue,
      nextValue: prop.proposedValue,
      previousPatch: prevPatch ? { ...prevPatch } : null,
      nextPatch: { ...patch },
      ...(baseVersion !== undefined ? { baseVersion } : {}),
    });
  }

  return { patches, entries, issues, invalid };
}
