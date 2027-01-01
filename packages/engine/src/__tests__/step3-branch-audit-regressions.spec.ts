import { ZenGridEngine } from '../index';

describe('Step 3 regressions: branch isolation, restore, audit & store rowCount', () => {
  it('isolates undo/redo stacks and parentBatchId across branches and checkpoints', () => {
    const engine = new ZenGridEngine<{ id: string; price: number }>();
    engine.dataPlane.setPage(0, [{ id: 'p1', price: 10 }]);

    const cp0 = engine.createCheckpoint('base');
    const bMain = engine.propose([{ rowId: 'p1', field: 'price', proposedValue: 12 }], { origin: 'human', actor: 'm' });

    const feat = engine.createBranch('feat', cp0.id);
    engine.checkoutBranch(feat.id);

    // feat has no undo entries yet (must NOT undo main's batch)
    expect(engine.tx.undoRedo.canUndo).toBe(false);
    expect(engine.undo()).toBeNull();
    expect(engine.getEffectiveValue('p1', 'price')).toBe(10);

    const bFeat = engine.propose([{ rowId: 'p1', field: 'price', proposedValue: 8 }], { origin: 'rule', actor: 'f' });
    const featRec = engine.tx.undoRedo.getRecord(bFeat.batchId);
    expect(featRec?.parentBatchId).toBeNull();

    // Switching back to main preserves main's undo stack
    engine.checkoutBranch('main');
    expect(engine.getEffectiveValue('p1', 'price')).toBe(12);
    const mainRec = engine.tx.undoRedo.getRecord(bMain.batchId);
    expect(mainRec?.parentBatchId).toBeNull();
    expect(engine.undo()?.batchId).toBe(bMain.batchId);
    expect(engine.getEffectiveValue('p1', 'price')).toBe(10);
    engine.dispose();
  });

  it('clears old validation rules/undo history and respects activeBranchId on restore', () => {
    const engine = new ZenGridEngine<{ id: string; v: number }>();
    engine.dataPlane.setPage(0, [{ id: 'r1', v: 1 }]);
    engine.registerRule({
      id: 'must-be-pos',
      name: 'positive',
      kind: 'validation',
      field: 'v',
      condition: { op: 'gt', left: { op: 'field', name: 'v' }, right: { op: 'literal', value: 0 } },
      message: 'must be positive',
      severity: 'error',
    });
    const cp = engine.createCheckpoint('c0');
    const br = engine.createBranch('alt', cp.id);
    engine.checkoutBranch(br.id);
    engine.propose([{ rowId: 'r1', field: 'v', proposedValue: 5 }], { origin: 'human', actor: 'u' });

    const snap = engine.serialize();
    expect(snap.activeBranchId).toBe(br.id);

    // Restore into engine with stale rule & stale undo history
    const target = new ZenGridEngine<{ id: string; v: number }>();
    target.dataPlane.setPage(0, [{ id: 'r1', v: 1 }]);
    target.registerRule({
      id: 'old-rule',
      name: 'old',
      kind: 'validation',
      field: 'v',
      condition: { op: 'gt', left: { op: 'field', name: 'v' }, right: { op: 'literal', value: 999 } },
      message: 'old rule',
      severity: 'error',
    });
    target.propose([{ rowId: 'r1', field: 'v', proposedValue: 2 }], { origin: 'human', actor: 'u' });

    target.restore({ ...snap, rules: [] });
    expect(target.tx.activeBranchId).toBe(br.id);
    expect(target.store.activeBranchId.value).toBe(br.id);
    expect(target.tx.undoRedo.canUndo).toBe(false);

    // Old rule (>999) must be gone
    const res = target.propose([{ rowId: 'r1', field: 'v', proposedValue: 10 }], { origin: 'human', actor: 'u' });
    expect(res.invalid).toBe(0);

    engine.dispose();
    target.dispose();
  });

  it('exports live reviewed/committed/rejected state, reviewerId, and handles bigint/composite/Date safely', () => {
    const engine = new ZenGridEngine<{ k: readonly (string | bigint)[]; amount: bigint; at: Date }>({
      getRowId: (r) => r.k,
    });
    const rowId = ['acct', 42n] as const;
    const when = new Date('2026-01-02T03:04:05.000Z');
    engine.dataPlane.setPage(0, [{ k: rowId, amount: 100n, at: when }]);

    const b1 = engine.propose([{ rowId, field: 'amount', proposedValue: 150n }], { origin: 'ai', actor: 'bot' });
    engine.acceptBatch(b1.batchId, 'alice');

    const json = engine.exportAudit({ format: 'json' });
    const parsed = JSON.parse(json) as Array<{ status: string; reviewerId?: string; proposedValue: string }>;
    expect(parsed[0].status).toBe('accepted');
    expect(parsed[0].reviewerId).toBe('alice');
    expect(parsed[0].proposedValue).toBe('150');

    // Commit and re-export
    engine.applyCommit({
      succeeded: [{ rowId, newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    const afterCommit = JSON.parse(engine.exportAudit()) as Array<{ status: string; reviewerId?: string }>;
    expect(afterCommit[0].status).toBe('committed');
    expect(afterCommit[0].reviewerId).toBe('alice');

    // Reject a new batch and check finalValue === baseValue
    const b2 = engine.propose([{ rowId, field: 'amount', proposedValue: 999n }], { origin: 'ai', actor: 'bot2' });
    engine.rejectBatch(b2.batchId, 'bob');
    const afterReject = JSON.parse(engine.exportAudit({ batchId: b2.batchId })) as Array<{
      status: string; reviewerId?: string; baseValue: string; finalValue: string;
    }>;
    expect(afterReject[0].status).toBe('rejected');
    expect(afterReject[0].reviewerId).toBe('bob');
    expect(afterReject[0].finalValue).toBe(afterReject[0].baseValue);
    engine.dispose();
  });

  it('updates store.rowCount whenever dataPlane rowCount changes', () => {
    const engine = new ZenGridEngine<{ id: string }>();
    expect(engine.store.rowCount.value).toBe(0);
    engine.dataPlane.setPage(0, [{ id: 'a' }, { id: 'b' }]);
    expect(engine.store.rowCount.value).toBe(2);
    engine.dataPlane.setRowCount(50);
    expect(engine.store.rowCount.value).toBe(50);
    engine.dataPlane.setRowCount(1);
    expect(engine.store.rowCount.value).toBe(1);
    engine.dispose();
  });
});
