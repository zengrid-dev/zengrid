/**
 * @zengrid/engine — Zero-DOM, Worker- and Node-safe tabular data kernel.
 *
 * Exports all nine §10.2 primitives:
 * 1. SchemaRegistry (`describeSchema`, `toJsonSchema`, aliases, PII redaction)
 * 2. SparseDataPlane (primitive/composite `RowId`, LRU paged chunks, pin/evict/reload)
 * 3. PatchOverlay (sparse `(rowId, field) -> Patch` staging layer)
 * 4. TransactionLog (single mutation pipeline for human/paste/import/rules/AI)
 * 5. SemanticUndoRedo (keyed by `(rowKey, field, batchId)`, conflict-aware `undoBatch`)
 * 6. BranchDagManager & audit export (checkpoints, DAG branching, JSON/NDJSON audit)
 * 7. Serializable zero-`eval` RuleIR (interpreter, strict serializer, SQL/GraphQL/REST adapters)
 * 8. EngineStore (per-instance `@preact/signals-core` store with effect teardown)
 * 9. Optimistic concurrency & partial-failure per-row retry protocol
 */

export const VERSION = '0.1.0';

// Shared engine types & key helpers
export {
  FORBIDDEN_KEYS,
  isForbiddenKey,
  encodeRowKey,
  encodePatchCellKey,
  isPlainObject,
  cloneValue,
} from './types';
export type {
  RowIdPrimitive,
  RowId,
  RowVersion,
  DataRow,
  PatchOrigin,
  PatchStatus,
  ValidationIssue,
} from './types';

// 1. SchemaRegistry
export { SchemaRegistry } from './schema/schema-registry';
export type { ResolvedField } from './schema/schema-registry';
export { compileSafePattern, validateColumnValue } from './schema/schema-validator';
export type {
  ColumnDataType,
  DataSensitivity,
  UnknownFieldPolicy,
  ColumnConstraints,
  ColumnFormatterDescriptor,
  ColumnSchema,
  SchemaDefinition,
  ColumnSchemaDescriptor,
  SchemaDescriptor,
} from './schema/schema-types';

// 2. SparseDataPlane
export { SparseDataPlane } from './data/sparse-data-plane';
export type {
  StoredRow,
  SparseDataPlaneOptions,
  SparseDataPlaneStats,
} from './data/sparse-data-plane';

// 3. PatchOverlay
export { PatchOverlay } from './patch/patch-overlay';
export type {
  PatchProvenanceMeta,
  PatchProposal,
  Patch,
  PatchFilter,
  PatchStats,
  SerializedPatchOverlay,
} from './patch/patch-types';

// 4, 5, 6, 9. TransactionLog, SemanticUndoRedo, BranchDag, Concurrency, Audit
export { TransactionLog } from './transaction/transaction-log';
export { SemanticUndoRedo } from './transaction/undo-redo';
export { BranchDagManager } from './transaction/branch-dag';
export {
  CommitTracker,
  detectVersionConflicts,
  prepareCommitPayloads,
  applyCommitResult,
} from './transaction/concurrency';
export { buildAuditRecords, exportAuditLog } from './transaction/audit-export';
export type { AuditExportOptions } from './transaction/audit-export';
export type {
  TransactionMeta,
  TransactionEntry,
  TransactionRecord,
  ProposeResult,
  UndoBatchResult,
  PrepareCommitOptions,
  CommitRowPayload,
  CommitResult,
  AppliedCommitSummary,
  Checkpoint,
  BranchNode,
  AuditRecord,
  EngineEvents,
} from './transaction/tx-types';

// 7. Serializable zero-eval RuleIR
export { evaluateRuleExpr, evaluateFilterAst } from './rules/rule-evaluator';
export type { RuleEvalOptions } from './rules/rule-evaluator';
export {
  assertRuleExpr,
  assertRuleIR,
  serializeRuleIR,
  parseRuleIR,
} from './rules/rule-serializer';
export { lowerToSql, lowerToGraphQL, lowerToRest } from './rules/rule-adapters';
export type { SqlLowerOptions } from './rules/rule-adapters';
export type {
  RuleExpr,
  FilterAst,
  ValidationRuleIR,
  TransformRuleIR,
  RuleIR,
  LoweredSqlResult,
  LoweredGraphQLResult,
  LoweredRestResult,
} from './rules/rule-types';

// 8. Per-instance reactive store
export { EngineStore, createEngineStore } from './reactive/engine-store';
export type { EngineStoreSnapshot } from './reactive/engine-store';

// Engine facade
export { ZenGridEngine } from './engine';
export type { ZenGridEngineOptions, SerializedEngineState } from './engine';
