import { ZenGridEngine } from '../index';

describe('Optimistic Concurrency & Partial-Failure Per-Row Retry', () => {
  it('detects stale baseVersion, handles partial commits, retries failed rows, and rebases conflicts', () => {
    const engine = new ZenGridEngine<{ id: string; amount: number; version: number }>({
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [
      { id: 'r1', amount: 10, version: 1 },
      { id: 'r2', amount: 20, version: 1 },
      { id: 'r3', amount: 30, version: 1 },
    ]);

    engine.propose(
      [
        { rowId: 'r1', field: 'amount', proposedValue: 15 },
        { rowId: 'r2', field: 'amount', proposedValue: 25 },
        { rowId: 'r3', field: 'amount', proposedValue: 35 },
      ],
      { origin: 'human', actor: 'alice', autoAccept: true }
    );

    const payloads = engine.prepareCommit();
    expect(payloads).toHaveLength(3);
    expect(payloads.every((p) => p.baseVersion === 1)).toBe(true);

    const summary = engine.applyCommit({
      succeeded: [{ rowId: 'r1', newVersion: 2 }],
      failed: [{ rowId: 'r2', message: 'Transient timeout', retryable: true }],
      conflicts: [{ rowId: 'r3', expectedVersion: 1, actualVersion: 4, serverValues: { amount: 99 } }],
    });

    expect(summary.committedRows).toBe(1);
    expect(summary.failedRows).toBe(1);
    expect(summary.conflictRows).toBe(1);
    expect(summary.retryableRowIds).toEqual(['r2']);

    expect(engine.dataPlane.getValue('r1', 'amount')).toBe(15);
    expect(engine.dataPlane.getVersion('r1')).toBe(2);
    expect(engine.changes.get('r2', 'amount')?.status).toBe('error');
    expect(engine.changes.get('r2', 'amount')?.retryCount).toBe(1);
    expect(engine.changes.get('r3', 'amount')?.status).toBe('conflict');
    expect(engine.changes.get('r3', 'amount')?.conflict?.serverValue).toBe(99);

    // Retry failed row
    const retrySummary = engine.applyCommit({
      succeeded: [{ rowId: 'r2', newVersion: 2 }],
      failed: [],
      conflicts: [],
    });
    expect(retrySummary.committedRows).toBe(1);
    expect(engine.dataPlane.getValue('r2', 'amount')).toBe(25);

    // Rebase conflicted row
    expect(engine.rebaseRow('r3', 4, { amount: 99 })).toBe(1);
    expect(engine.changes.get('r3', 'amount')?.status).toBe('pending');
    expect(engine.changes.get('r3', 'amount')?.baseValue).toBe(99);
    engine.dispose();
  });
});
