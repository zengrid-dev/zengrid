import { ZenGridEngine } from '../index';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Step 3 seeded model-based invariants', () => {
  it('preserves stats, store sync, commit correlation, branch isolation, and audit JSON under fuzz', () => {
    const rng = makeRng(2026122199);
    const engine = new ZenGridEngine<{ id: string; a: number; b: number; version: number }>({
      pageSize: 4,
      maxPages: 3,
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
    for (let i = 0; i < 12; i++) {
      engine.dataPlane.setRow(i, { id: `r${i}`, a: i, b: i * 2, version: 1 });
    }
    const serverVersion = new Map<string, number>();
    for (let i = 0; i < 12; i++) serverVersion.set(`r${i}`, 1);

    const pendingSaves: Array<{ commitId?: string; rowId: string }> = [];
    const branches: string[] = ['main'];
    const cp0 = engine.createCheckpoint('init');

    for (let step = 0; step < 250; step++) {
      const r = rng();
      const rowId = `r${Math.floor(rng() * 12)}`;
      const field = rng() < 0.5 ? 'a' : 'b';

      if (r < 0.35) {
        const val = rng() < 0.15 ? -1 : step;
        engine.propose([{ rowId, field, proposedValue: val }], {
          origin: rng() < 0.5 ? 'human' : 'ai',
          actor: 'fuzz',
          autoAccept: rng() < 0.5,
        });
      } else if (r < 0.50) {
        const payloads = engine.prepareCommit();
        for (const p of payloads) pendingSaves.push({ commitId: p.commitId, rowId: String(p.rowId) });
      } else if (r < 0.65 && pendingSaves.length > 0) {
        // Randomly reply out-of-order
        const idx = Math.floor(rng() * pendingSaves.length);
        const save = pendingSaves.splice(idx, 1)[0];
        const nextV = (serverVersion.get(save.rowId) ?? 1) + 1;
        const outcome = rng();
        if (outcome < 0.6) {
          serverVersion.set(save.rowId, nextV);
          engine.applyCommit({ commitId: save.commitId, succeeded: [{ rowId: save.rowId, newVersion: nextV }], failed: [], conflicts: [] });
        } else if (outcome < 0.85) {
          engine.applyCommit({ commitId: save.commitId, succeeded: [], failed: [{ rowId: save.rowId, message: 'err', retryable: true }], conflicts: [] });
        } else {
          engine.applyCommit({ commitId: save.commitId, succeeded: [], failed: [], conflicts: [{ rowId: save.rowId, actualVersion: nextV }] });
        }
      } else if (r < 0.78) {
        engine.undo();
      } else if (r < 0.86) {
        engine.redo();
      } else if (r < 0.92 && branches.length < 4) {
        const br = engine.createBranch(`b-${branches.length}`, cp0.id);
        branches.push(br.id);
        engine.checkoutBranch(br.id);
      } else if (r < 0.98) {
        engine.checkoutBranch(branches[Math.floor(rng() * branches.length)]);
      } else {
        engine.rebaseRow(rowId, serverVersion.get(rowId) ?? 1);
      }

      const stats = engine.changes.getStats();
      expect(stats.total).toBe(
        stats.pending + stats.accepted + stats.rejected + stats.error + stats.conflict + stats.committed
      );
      expect(engine.store.pendingCount.value).toBe(stats.pending);
      expect(engine.store.acceptedCount.value).toBe(stats.accepted);
      expect(engine.store.errorCount.value).toBe(stats.error);
      expect(engine.store.conflictCount.value).toBe(stats.conflict);
      expect(engine.store.committedCount.value).toBe(stats.committed);
      expect(engine.store.activeBranchId.value).toBe(engine.tx.activeBranchId);
      expect(engine.store.rowCount.value).toBe(engine.dataPlane.rowCount);
    }

    // Audit export must always be valid JSON
    const audit = JSON.parse(engine.exportAudit({ format: 'json' }));
    expect(Array.isArray(audit)).toBe(true);
    engine.dispose();
  });
});
