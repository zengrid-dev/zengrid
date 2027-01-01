import { ZenGridEngine } from '../index';
import { CommitTracker } from '../transaction/concurrency';

describe('Step 3 second review: transaction, store & concurrency regressions', () => {
  it('does not change parent audit/export history when reverting a batch on a child branch', () => {
    const engine = new ZenGridEngine<{ id: string; price: number }>({ instanceId: 'audit-branch-iso' });
    engine.dataPlane.setPage(0, [{ id: 'p1', price: 10 }]);

    const b1 = engine.propose([{ rowId: 'p1', field: 'price', proposedValue: 25 }], {
      origin: 'human',
      actor: 'alice',
    });

    const child = engine.createBranch('what-if');
    engine.checkoutBranch(child.id);
    expect(engine.getEffectiveValue('p1', 'price')).toBe(25);

    const reverted = engine.undoBatch(b1.batchId);
    expect(reverted.applied).toBe(1);
    expect(engine.getEffectiveValue('p1', 'price')).toBe(10);

    // Parent audit history must remain un-reverted with finalValue 25
    const mainAuditWhileOnChild = JSON.parse(engine.exportAudit({ branchId: 'main' })) as Array<{
      batchId: string;
      reverted?: boolean;
      finalValue: number;
      status: string;
    }>;
    expect(mainAuditWhileOnChild).toHaveLength(1);
    expect(mainAuditWhileOnChild[0].reverted).toBeUndefined();
    expect(mainAuditWhileOnChild[0].finalValue).toBe(25);

    engine.checkoutBranch('main');
    expect(engine.getEffectiveValue('p1', 'price')).toBe(25);
    const mainAuditBackOnMain = JSON.parse(engine.exportAudit({ branchId: 'main' })) as Array<{
      reverted?: boolean;
      finalValue: number;
    }>;
    expect(mainAuditBackOnMain[0].reverted).toBeUndefined();
    expect(mainAuditBackOnMain[0].finalValue).toBe(25);
    engine.dispose();
  });

  it('prunes CommitTracker sequence tracking memory when no responses remain in flight', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; b: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, b: 2, version: 1 }]);

    const tracker = new CommitTracker() as CommitTracker & {
      getTrackingStats?: () => { inFlight: number; byRow: number; byCell: number };
    };

    engine.propose(
      [
        { rowId: 'r1', field: 'a', proposedValue: 10 },
        { rowId: 'r1', field: 'b', proposedValue: 20 },
      ],
      { origin: 'human', actor: 'u', autoAccept: true }
    );
    const p1 = tracker.prepare(engine.changes, engine.dataPlane);
    expect(p1).toHaveLength(1);
    tracker.apply(engine.changes, engine.dataPlane, {
      commitId: p1[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });

    expect(tracker.getTrackingStats).toBeDefined();
    expect(tracker.getTrackingStats?.()).toEqual({ inFlight: 0, byRow: 0, byCell: 0 });
    engine.dispose();
  });

  it('releases dataPlane rowCount listener on engine disposal', () => {
    const engine = new ZenGridEngine<{ id: string }>();
    engine.dataPlane.setPage(0, [{ id: 'a' }]);
    expect(engine.store.rowCount.value).toBe(1);

    const syncSpy = jest.spyOn(engine.store, 'sync');
    engine.dispose();

    engine.dataPlane.setRowCount(10);
    engine.dataPlane.setPage(0, [{ id: 'a' }, { id: 'b' }]);
    expect(syncSpy).not.toHaveBeenCalled();
  });

  it('does not regress dataPlane.version across disjoint fields on stale overlapping success', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; b: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, b: 2, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const saveA = engine.prepareCommit();

    engine.propose([{ rowId: 'r1', field: 'b', proposedValue: 20 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const saveB = engine.prepareCommit();

    // saveB succeeds first -> version becomes 3
    engine.applyCommit({
      commitId: saveB[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 3 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.dataPlane.getVersion('r1')).toBe(3);
    expect(engine.changes.get('r1', 'a')?.baseVersion).toBe(3);

    // Late saveA arrives with version 2 -> must NOT regress dataPlane.version or patch.baseVersion
    engine.applyCommit({
      commitId: saveA[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.dataPlane.getVersion('r1')).toBe(3);
    expect(engine.changes.get('r1', 'a')?.baseVersion).toBe(3);
    engine.dispose();
  });

  it('does not regress patch.baseVersion when an older save succeeds for the same patch revision', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const save1 = engine.prepareCommit();
    // Duplicate/retry prepare for the exact same patch revision
    const save2 = engine.prepareCommit();

    engine.applyCommit({
      commitId: save2[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 3 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.changes.get('r1', 'a')?.baseVersion).toBe(3);

    engine.applyCommit({
      commitId: save1[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.changes.get('r1', 'a')?.baseVersion).toBe(3);
    expect(engine.dataPlane.getVersion('r1')).toBe(3);
    engine.dispose();
  });

  it('does not produce phantom retries for stale commit failures', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const save1 = engine.prepareCommit();

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 20 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const save2 = engine.prepareCommit();

    engine.applyCommit({
      commitId: save2[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 3 }],
      failed: [],
      conflicts: [],
    });

    const staleFail = engine.applyCommit({
      commitId: save1[0].commitId,
      succeeded: [],
      failed: [{ rowId: 'r1', message: 'Late timeout', retryable: true }],
      conflicts: [],
    });
    expect(staleFail.retryableRowIds).toEqual([]);
    expect(staleFail.failedRows).toBe(0);
    expect(engine.changes.get('r1', 'a')?.status).toBe('committed');
    expect(engine.prepareCommit()).toEqual([]);
    engine.dispose();
  });

  it('rejects ambiguous missing commitId when multiple overlapping commits are in flight', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const save1 = engine.prepareCommit();

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 20 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const save2 = engine.prepareCommit();

    expect(() =>
      engine.applyCommit({
        succeeded: [{ rowId: 'r1', newVersion: 2 }],
        failed: [],
        conflicts: [],
      })
    ).toThrow(/ambiguous/i);

    // State must remain untouched and explicit commitId calls must still succeed
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(1);
    const res2 = engine.applyCommit({
      commitId: save2[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 3 }],
      failed: [],
      conflicts: [],
    });
    expect(res2.committedRows).toBe(1);
    engine.applyCommit({
      commitId: save1[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(20);
    expect(engine.dataPlane.getVersion('r1')).toBe(3);
    engine.dispose();
  });

  it('guards async commit apply across branch switches and ignores duplicate commit replies', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], {
      origin: 'human',
      actor: 'u',
      autoAccept: true,
    });
    const saveMain = engine.prepareCommit();

    const child = engine.createBranch('sandbox');
    engine.checkoutBranch(child.id);

    // Applying main's commit while on child branch must NOT mutate child or dataPlane
    const wrongBranch = engine.applyCommit({
      commitId: saveMain[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(wrongBranch).toEqual({ committedRows: 0, failedRows: 0, conflictRows: 0, retryableRowIds: [] });
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(1);

    // Switching back to main allows applying the original commit once
    engine.checkoutBranch('main');
    const first = engine.applyCommit({
      commitId: saveMain[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(first.committedRows).toBe(1);
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(10);

    // Duplicate reply is safely ignored
    const dup = engine.applyCommit({
      commitId: saveMain[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 99 }],
      failed: [],
      conflicts: [],
    });
    expect(dup.committedRows).toBe(0);
    expect(engine.dataPlane.getVersion('r1')).toBe(2);
    engine.dispose();
  });
});
