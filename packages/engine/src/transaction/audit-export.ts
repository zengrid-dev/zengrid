import type { PatchOverlay } from '../patch/patch-overlay';
import type { SchemaRegistry } from '../schema/schema-registry';
import type { AuditRecord, TransactionRecord } from './tx-types';

export interface AuditExportOptions {
  /** Output format (default: 'json'). */
  readonly format?: 'json' | 'ndjson';
  /** Redact fields flagged `pii` or `restricted` in SchemaRegistry. */
  readonly redactPii?: boolean;
  /** Filter by branchId, batchId, or origin. */
  readonly branchId?: string;
  readonly batchId?: string;
  readonly origin?: string;
}

function safeJsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  return value;
}

/** Build structured lineage AuditRecords from recorded transactions and live overlay state. */
export function buildAuditRecords(
  transactions: readonly TransactionRecord[],
  schema: SchemaRegistry | null,
  options: AuditExportOptions = {},
  overlay?: PatchOverlay,
  activeBranchId?: string
): AuditRecord[] {
  const redact = options.redactPii ?? false;
  const out: AuditRecord[] = [];

  for (const tx of transactions) {
    if (options.branchId && tx.branchId !== options.branchId) continue;
    if (options.batchId && tx.batchId !== options.batchId) continue;
    if (options.origin && tx.origin !== options.origin) continue;
    const useLiveOverlay = !activeBranchId || tx.branchId === activeBranchId;

    for (const entry of tx.entries) {
      const col = schema?.getColumn(entry.field);
      const isSensitive =
        redact && col !== undefined && (col.sensitivity === 'pii' || col.sensitivity === 'restricted');
      const mask = (v: unknown) => (isSensitive ? '[REDACTED]' : v);
      const live = useLiveOverlay ? overlay?.getByKeys(entry.rowKey, entry.field) : undefined;
      const p = live && live.batchId === tx.batchId ? live : entry.nextPatch;
      const status = p.status;
      const reviewerId = p.meta?.reviewerId ?? entry.nextPatch.meta?.reviewerId;
      const finalValue = tx.reverted || status === 'rejected' ? entry.previousValue : p.proposedValue;

      out.push({
        batchId: tx.batchId,
        branchId: tx.branchId,
        rowId: entry.rowId,
        rowKey: entry.rowKey,
        field: entry.field,
        baseValue: mask(entry.previousValue),
        proposedValue: mask(p.proposedValue),
        finalValue: mask(finalValue),
        origin: p.origin,
        actor: p.actor,
        status,
        ...(tx.reverted ? { reverted: true } : {}),
        ...(p.reason !== undefined ? { reason: p.reason } : {}),
        ...(p.confidence !== undefined ? { confidence: p.confidence } : {}),
        ...(p.meta?.modelVersion ? { modelVersion: p.meta.modelVersion } : {}),
        ...(p.meta?.promptHash ? { promptHash: p.meta.promptHash } : {}),
        ...(reviewerId ? { reviewerId } : {}),
        ...(p.baseVersion !== undefined ? { baseVersion: p.baseVersion } : {}),
        timestamp: tx.timestamp,
      });
    }
  }
  return out;
}

/** Export compliance audit lineage as safe JSON or NDJSON (handles bigint, composite RowId, Date). */
export function exportAuditLog(
  transactions: readonly TransactionRecord[],
  schema: SchemaRegistry | null,
  options: AuditExportOptions = {},
  overlay?: PatchOverlay,
  activeBranchId?: string
): string {
  const records = buildAuditRecords(transactions, schema, options, overlay, activeBranchId);
  if ((options.format ?? 'json') === 'ndjson') {
    return records.map((r) => JSON.stringify(r, safeJsonReplacer)).join('\n');
  }
  return JSON.stringify(records, safeJsonReplacer, 2);
}
