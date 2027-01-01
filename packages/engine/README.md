# `@zengrid/engine`

Engine 0.1.0 ships with Core 1.7.0 and Shared 1.4.0. Grid consumers install Core. Standalone users can import `ZenGridEngine` from `@zengrid/engine`.

Zero-DOM, Web Worker- and Node.js-safe tabular data kernel for ZenGrid.

It compiles cleanly under TypeScript with `lib: ["ES2022"]` and `types: []` — no `window`, `document`, or DOM APIs anywhere.

## Included Primitives

1. **`SchemaRegistry`** — `describeSchema()`, `toJsonSchema()`, types, constraints, `sensitivity` (`pii` / `restricted`), rename `aliases`, `unknownFieldPolicy` (`preserve` | `hide` | `warn`), runtime `validateRow()` / `redactRow()`.
2. **`SparseDataPlane`** — primitive and composite `RowId`s encoded via `@zengrid/shared` `canonicalKey`/`encodeCompositeKey`, backed by `PagedChunkStore` LRU pages with `pinPage` / `unpinPage` / `discardPage` / `reloadPage`.
3. **`PatchOverlay`** — sparse `(rowId, field) -> Patch` staging layer with provenance (`origin`, `actor`, `reason`, `confidence`, `status`, `baseVersion`, `batchId`).
4. **`TransactionLog`** — single mutation pipeline (`propose` → validate → stage → commit/revert) used by human edits, paste, autofill, import, rules, and AI proposals.
5. **`SemanticUndoRedo`** — keyed by `(rowKey, field, batchId)` so undo survives sort/filter/page/reload; conflict-aware `undoBatch(batchId)` protects later edits.
6. **`BranchDagManager` & Audit Export** — time-travel checkpoints, isolated `"what-if"` DAG branches, and JSON/NDJSON compliance audit export (with optional PII redaction).
7. **`RuleIR`** — pure JSON-serializable, zero-`eval` AST for validations, transforms, and `FilterAst`, with safe interpreter (`evaluateRuleExpr`) and lowering adapters (`lowerToSql`, `lowerToGraphQL`, `lowerToRest`) returning explicit `limitations[]`.
8. **`EngineStore`** — per-engine `@preact/signals-core` store scoped to `instanceId` with tracked effect teardown (`dispose()`).
9. **Optimistic Concurrency & Partial-Failure Retry** — `checkConflicts()`, `prepareCommit()`, `applyCommit()`, and `rebaseRow()`.

## Quick Example

```ts
import { ZenGridEngine, parseRuleIR } from '@zengrid/engine';

const engine = new ZenGridEngine({
  instanceId: 'payroll-grid',
  pageSize: 256,
  maxPages: 32,
  getRowId: (row) => [String(row.tenantId), String(row.empId)],
  getRowVersion: (row) => row.version as number,
  schema: {
    version: 1,
    primaryKey: ['tenantId', 'empId'],
    unknownFieldPolicy: 'warn',
    columns: [
      { field: 'tenantId', type: 'string', constraints: { required: true } },
      { field: 'empId', type: 'string', constraints: { required: true } },
      { field: 'email', type: 'string', sensitivity: 'pii' },
      { field: 'salary', type: 'number', constraints: { min: 0 }, aliases: ['base_pay'] },
    ],
  },
});

engine.dataPlane.setPage(0, [
  { tenantId: 'acme', empId: 'E1', email: 'a@acme.io', salary: 100000, version: 1 },
]);

const rule = parseRuleIR(JSON.stringify({
  id: 'min-salary',
  name: 'Minimum salary check',
  kind: 'validation',
  field: 'salary',
  condition: { op: 'gte', left: { op: 'field', name: 'salary' }, right: { op: 'literal', value: 50000 } },
  message: 'Salary must be at least 50000',
  severity: 'error',
}));
engine.registerRule(rule);

const res = engine.propose(
  [{ rowId: ['acme', 'E1'], field: 'base_pay', proposedValue: 112000, confidence: 0.96 }],
  { origin: 'ai', actor: 'comp-agent', autoAccept: false, provenance: { modelVersion: 'gpt-x', promptHash: 'sha256:abc' } }
);

engine.acceptBatch(res.batchId, 'hr-reviewer');
const payloads = engine.prepareCommit();
engine.applyCommit({
  succeeded: [{ rowId: ['acme', 'E1'], newVersion: 2 }],
  failed: [],
  conflicts: [],
});

const ndjson = engine.exportAudit({ format: 'ndjson', redactPii: true });
engine.dispose();
```

## Commit Correlation Protocol

1. `prepareCommit(opts)` assigns a monotonic `commitId` to every returned `CommitRowPayload` and snapshots each submitted cell's `(field, proposedValue, baseVersion, patchRev)`. Pending and schema-invalid cells are never included.
2. Pass that `commitId` back in `applyCommit({ commitId, succeeded, failed, conflicts })` so replies correlate strictly to the exact submitted cells (legacy callers omitting `commitId` still fall back safely to matching open submissions or accepted-only cells).
3. Overlapping & out-of-order saves: newer edits made while a save is in flight keep their staged status and rebase `baseValue`/`baseVersion` onto the succeeded save; stale replies with an older commit sequence never roll back `dataPlane` values or versions.
4. Partial failure & retry: retryable commit failures (`retryable !== false`) are tracked separately from schema validation errors so subsequent `prepareCommit()` / `prepareCommit({ rowIds })` calls retry only transient failures and never resend schema-invalid cells.
5. `rebaseRow(rowId, nextBaseVersion, nextRowValues)` updates non-committed patches and clears `conflict` back to `pending` without mutating committed patches.

## Integrating from `@zengrid/core` (Step 4)

1. Instantiate one `ZenGridEngine` inside `GridCore` (passing `grid.id` as `instanceId`).
2. Route all edits (`editing-plugin`, `clipboard-plugin`, `autofill-manager`, formulas, and AI proposals) through `engine.propose(patches, { origin, actor })`.
3. Map UI view indices to `RowId` via `engine.dataPlane.getRecord(rowId)` at the API boundary so sort/filter/page never corrupt undo or staged diffs.
4. Read `engine.getEffectiveValue(rowId, field)` in cell rendering and subscribe to `engine.store.*` signals (`pendingCount`, `errorCount`, `conflictCount`, `canUndo`, `canRedo`) in Angular/React wrappers.
5. Call `engine.dispose()` in `grid.destroy()` to tear down all scoped signal effects.
