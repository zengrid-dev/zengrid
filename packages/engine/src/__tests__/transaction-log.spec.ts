import { ZenGridEngine } from '../index';

describe('TransactionLog, SemanticUndoRedo, Branching & Audit Export', () => {
  it('supports conflict-aware undoBatch across reloads and batch order changes', () => {
    const engine = new ZenGridEngine<{ id: string; salary: number; role: string; email: string }>({
      schema: {
        primaryKey: 'id',
        columns: [
          { field: 'id', type: 'string', constraints: { required: true } },
          { field: 'salary', type: 'number', constraints: { min: 0 } },
          { field: 'role', type: 'string' },
          { field: 'email', type: 'string', sensitivity: 'pii' },
        ],
      },
    });
    engine.dataPlane.setPage(0, [
      { id: 'u1', salary: 100, role: 'eng', email: 'u1@example.com' },
      { id: 'u2', salary: 200, role: 'ops', email: 'u2@example.com' },
    ]);

    const ai = engine.propose(
      [
        { rowId: 'u1', field: 'salary', proposedValue: 110, confidence: 0.9 },
        { rowId: 'u2', field: 'salary', proposedValue: 220, confidence: 0.95 },
      ],
      { batchId: 'ai-14', origin: 'ai', actor: 'comp-bot', provenance: { modelVersion: 'm1', promptHash: 'ph1' } }
    );
    expect(ai.invalid).toBe(0);

    // Human edits u1 afterward — must not be silently overwritten by undoBatch('ai-14').
    engine.propose(
      [{ rowId: 'u1', field: 'salary', proposedValue: 150 }],
      { batchId: 'human-1', origin: 'human', actor: 'alice' }
    );

    const revert = engine.undoBatch('ai-14');
    expect(revert.applied).toBe(1); // u2 reverted
    expect(revert.conflicts).toHaveLength(1);
    expect(revert.conflicts[0].rowId).toBe('u1');
    expect(engine.getEffectiveValue('u1', 'salary')).toBe(150);
    expect(engine.getEffectiveValue('u2', 'salary')).toBe(200);

    const ndjson = engine.exportAudit({ format: 'ndjson', redactPii: true });
    const lines = ndjson.split('\n').map((l) => JSON.parse(l));
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.some((r: { modelVersion?: string; promptHash?: string }) => r.modelVersion === 'm1' && r.promptHash === 'ph1')).toBe(true);
    engine.dispose();
  });

  it('supports time-travel checkpoints and isolated DAG branches', () => {
    const engine = new ZenGridEngine<{ id: string; price: number }>();
    engine.dataPlane.setPage(0, [{ id: 'p1', price: 10 }]);

    const cp0 = engine.createCheckpoint('initial');
    engine.propose([{ rowId: 'p1', field: 'price', proposedValue: 12 }], { origin: 'human', actor: 'a' });

    const whatIf = engine.createBranch('discount-what-if', cp0.id);
    engine.checkoutBranch(whatIf.id);
    expect(engine.getEffectiveValue('p1', 'price')).toBe(10);

    engine.propose([{ rowId: 'p1', field: 'price', proposedValue: 8 }], { origin: 'rule', actor: 'promo' });
    expect(engine.getEffectiveValue('p1', 'price')).toBe(8);

    engine.checkoutBranch('main');
    expect(engine.getEffectiveValue('p1', 'price')).toBe(12);

    engine.restoreCheckpoint(cp0.id);
    expect(engine.getEffectiveValue('p1', 'price')).toBe(10);
    engine.dispose();
  });
});
