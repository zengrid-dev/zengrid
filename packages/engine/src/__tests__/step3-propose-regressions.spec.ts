import { ZenGridEngine } from '../index';

describe('Step 3 regressions: propose atomicity, validation, pinning & data plane', () => {
  it('makes propose atomic when a later field is forbidden', () => {
    const engine = new ZenGridEngine<{ id: string; a: number }>();
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1 }]);

    expect(() =>
      engine.propose(
        [
          { rowId: 'r1', field: 'a', proposedValue: 99 },
          { rowId: 'r1', field: '__proto__', proposedValue: {} },
        ],
        { origin: 'human', actor: 'u' }
      )
    ).toThrow(TypeError);

    expect(engine.changes.get('r1', 'a')).toBeUndefined();
    expect(engine.changes.getStats().total).toBe(0);
    expect(engine.tx.undoRedo.canUndo).toBe(false);
    engine.dispose();
  });

  it('rejects duplicate batchId collisions', () => {
    const engine = new ZenGridEngine<{ id: string; a: number }>();
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1 }]);

    engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 2 }], { batchId: 'b1', origin: 'human', actor: 'u' });
    expect(() =>
      engine.propose([{ rowId: 'r1', field: 'a', proposedValue: 3 }], { batchId: 'b1', origin: 'human', actor: 'u' })
    ).toThrow(/batch/i);
    expect(engine.getEffectiveValue('r1', 'a')).toBe(2);
    engine.dispose();
  });

  it('reverts same-field duplicate proposals within a single batch on undo', () => {
    const engine = new ZenGridEngine<{ id: string; a: number }>();
    engine.dataPlane.setPage(0, [{ id: 'r1', a: 1 }]);

    engine.propose(
      [
        { rowId: 'r1', field: 'a', proposedValue: 10 },
        { rowId: 'r1', field: 'a', proposedValue: 20 },
      ],
      { origin: 'human', actor: 'u' }
    );
    expect(engine.getEffectiveValue('r1', 'a')).toBe(20);
    engine.undo();
    expect(engine.changes.get('r1', 'a')).toBeUndefined();
    expect(engine.getEffectiveValue('r1', 'a')).toBe(1);
    engine.redo();
    expect(engine.getEffectiveValue('r1', 'a')).toBe(20);
    engine.dispose();
  });

  it('validates multi-field rules against final effective staged row including prior pending patches', () => {
    const engine = new ZenGridEngine<{ id: string; status: string; note: string }>();
    engine.dataPlane.setPage(0, [{ id: 'r1', status: 'open', note: '' }]);
    engine.registerRule({
      id: 'closed-needs-note',
      name: 'closed needs note',
      kind: 'validation',
      field: 'note',
      condition: {
        op: 'or',
        args: [
          { op: 'neq', left: { op: 'field', name: 'status' }, right: { op: 'literal', value: 'closed' } },
          { op: 'neq', left: { op: 'field', name: 'note' }, right: { op: 'literal', value: '' } },
        ],
      },
      message: 'note required when closed',
      severity: 'error',
    });

    // Prior pending patch changes status to closed
    engine.propose([{ rowId: 'r1', field: 'status', proposedValue: 'closed' }], { origin: 'human', actor: 'u' });
    // Now setting note to '' must see prior pending status === 'closed' and fail!
    const res = engine.propose([{ rowId: 'r1', field: 'note', proposedValue: '' }], { origin: 'human', actor: 'u' });
    expect(res.invalid).toBe(1);

    // Same-batch: setting status='closed' and note='' together must fail!
    engine.dataPlane.setRow(1, { id: 'r2', status: 'open', note: 'ok' });
    const res2 = engine.propose(
      [
        { rowId: 'r2', field: 'status', proposedValue: 'closed' },
        { rowId: 'r2', field: 'note', proposedValue: '' },
      ],
      { origin: 'human', actor: 'u' }
    );
    expect(res2.invalid).toBe(1);

    engine.dispose();
  });

  it('does not permanently pin pages, preserves base/version on evicted re-edit, and bounds clean versions', () => {
    const engine = new ZenGridEngine<{ id: string; val: number; version: number }>({
      pageSize: 2,
      maxPages: 2,
      getRowVersion: (r) => r.version,
    });
    engine.dataPlane.setPage(0, [
      { id: 'r0', val: 10, version: 7 },
      { id: 'r1', val: 20, version: 8 },
    ]);
    engine.propose([{ rowId: 'r0', field: 'val', proposedValue: 11 }], { origin: 'human', actor: 'u' });

    // Load more pages so page 0 can be evicted (no permanent pin!)
    engine.dataPlane.setPage(1, [
      { id: 'r2', val: 30, version: 1 },
      { id: 'r3', val: 40, version: 1 },
    ]);
    engine.dataPlane.setPage(2, [
      { id: 'r4', val: 50, version: 1 },
      { id: 'r5', val: 60, version: 1 },
    ]);

    expect(engine.dataPlane.hasRow('r0')).toBe(false);
    // Re-edit evicted r0 — must preserve original baseValue=10 and baseVersion=7
    engine.propose([{ rowId: 'r0', field: 'val', proposedValue: 12 }], { origin: 'human', actor: 'u' });
    const patch = engine.changes.get('r0', 'val');
    expect(patch?.baseValue).toBe(10);
    expect(patch?.baseVersion).toBe(7);

    // Clean evicted rows (r1, r2, r3) should not accumulate unboundedly in trackedVersions
    expect(engine.dataPlane.getStats().trackedVersions).toBeLessThanOrEqual(5);

    // Shrinking rowCount clears stale cached indices
    engine.dataPlane.setRowCount(2);
    expect(engine.dataPlane.hasRow('r4')).toBe(false);
    engine.dispose();
  });
});
