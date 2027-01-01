import { ZenGridEngine } from '../index';

describe('Step 3 regressions: commit correlation protocol', () => {
  it('does not commit pending or schema-error cells in the same row as an accepted cell', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; b: number; c: number; version: number }>({
      getRowVersion: (r) => r.version,
      schema: {
        primaryKey: 'id',
        columns: [
          { field: 'id', type: 'string' },
          { field: 'a', type: 'number', constraints: { min: 0 } },
          { field: 'b', type: 'number', constraints: { min: 0 } },
          { field: 'c', type: 'number', constraints: { min: 0 } },
        ],
      },
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, b: 2, c: 3, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], { origin: 'human', actor: 'u', autoAccept: true });
    engine.propose([{ rowId: 'r1', field: 'b', proposedValue: 20 }], { origin: 'ai', actor: 'bot' }); // pending
    engine.propose([{ rowId: 'r1', field: 'c', proposedValue: -5 }], { origin: 'human', actor: 'u', autoAccept: true }); // schema error

    const payloads = engine.prepareCommit();
    expect(payloads).toHaveLength(1);
    expect(payloads[0].changes).toEqual({ a: 10 });

    engine.applyCommit({
      commitId: payloads[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });

    expect(engine.changes.get('r1', 'a')?.status).toBe('committed');
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(10);
    expect(engine.changes.get('r1', 'b')?.status).toBe('pending');
    expect(engine.dataPlane.getValue('r1', 'b')).toBe(2);
    expect(engine.changes.get('r1', 'c')?.status).toBe('error');
    expect(engine.dataPlane.getValue('r1', 'c')).toBe(3);
    engine.dispose();
  });

  it('does not mark a newer edit committed when an older save response arrives', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], { origin: 'human', actor: 'u', autoAccept: true });
    const save1 = engine.prepareCommit();

    // Newer edit arrives while save1 is in flight
    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 20 }], { origin: 'human', actor: 'u', autoAccept: true });

    engine.applyCommit({
      commitId: save1[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });

    expect(engine.dataPlane.getValue('r1', 'a')).toBe(10);
    expect(engine.dataPlane.getVersion('r1')).toBe(2);
    expect(engine.changes.get('r1', 'a')?.status).toBe('accepted');
    expect(engine.changes.get('r1', 'a')?.proposedValue).toBe(20);
    expect(engine.changes.get('r1', 'a')?.baseVersion).toBe(2);
    engine.dispose();
  });

  it('handles overlapping saves and ignores out-of-order stale replies', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, version: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], { origin: 'human', actor: 'u', autoAccept: true });
    const save1 = engine.prepareCommit();

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 20 }], { origin: 'human', actor: 'u', autoAccept: true });
    const save2 = engine.prepareCommit();

    // Out-of-order: save2 succeeds first
    engine.applyCommit({
      commitId: save2[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 3 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(20);
    expect(engine.dataPlane.getVersion('r1')).toBe(3);
    expect(engine.changes.get('r1', 'a')?.status).toBe('committed');

    // Late save1 arrives — must NOT roll back dataPlane or patch status
    engine.applyCommit({
      commitId: save1[0].commitId,
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(engine.dataPlane.getValue('r1', 'a')).toBe(20);
    expect(engine.dataPlane.getVersion('r1')).toBe(3);
    expect(engine.changes.get('r1', 'a')?.status).toBe('committed');
    engine.dispose();
  });

  it('prepares retryable commit failures without resending schema-invalid cells', () => {
    const engine = new ZenGridEngine<{ id: string; a: number; b: number; version: number }>({
      getRowVersion: (r) => r.version,
      schema: {
        primaryKey: 'id',
        columns: [
          { field: 'id', type: 'string' },
          { field: 'a', type: 'number', constraints: { min: 0 } },
          { field: 'b', type: 'number', constraints: { min: 0 } },
        ],
      },
    });
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1, b: 2, version: 1 }]);
    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 10 }], { origin: 'human', actor: 'u', autoAccept: true });
    engine.propose([{ rowId: 'r1', field: 'b', proposedValue: -9 }], { origin: 'human', actor: 'u', autoAccept: true });

    const first = engine.prepareCommit();
    expect(first[0].changes).toEqual({ a: 10 });

    const failSummary = engine.applyCommit({
      commitId: first[0].commitId,
      succeeded: [],
      failed: [{ rowId: 'r1', message: 'Network timeout', retryable: true }],
      conflicts: [],
    });
    expect(failSummary.retryableRowIds).toEqual(['r1']);

    const retry = engine.prepareCommit({ rowIds: failSummary.retryableRowIds });
    expect(retry).toHaveLength(1);
    expect(retry[0].changes).toEqual({ a: 10 });
    expect('b' in retry[0].changes).toBe(false);
    engine.dispose();
  });
});
