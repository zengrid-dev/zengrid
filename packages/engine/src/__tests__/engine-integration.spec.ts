import { ZenGridEngine } from '../index';

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Engine seeded property & integration invariants', () => {
  it('maintains overlay/stats/undo invariants under seeded random sequences', () => {
    const rng = makeRng(20261221);
    const engine = new ZenGridEngine<{ id: string; x: number }>({
      pageSize: 8,
      maxPages: 4,
    });
    for (let i = 0; i < 32; i++) {
      engine.dataPlane.setRow(i, { id: `row-${i}`, x: i });
    }

    for (let step = 0; step < 150; step++) {
      const r = rng();
      if (r < 0.65) {
        const idx = Math.floor(rng() * 32);
        engine.propose(
          [{ rowId: `row-${idx}`, field: 'x', proposedValue: step }],
          { origin: step % 3 === 0 ? 'ai' : 'human', actor: 'fuzz' }
        );
      } else if (r < 0.85) {
        engine.undo();
      } else {
        engine.redo();
      }
      const stats = engine.changes.getStats();
      expect(stats.total).toBe(
        stats.pending + stats.accepted + stats.rejected + stats.error + stats.conflict + stats.committed
      );
      expect(engine.store.pendingCount.value).toBe(stats.pending);
    }

    const snap = engine.serialize();
    const copy = new ZenGridEngine<{ id: string; x: number }>();
    copy.restore(snap);
    expect(copy.changes.getStats()).toEqual(engine.changes.getStats());

    engine.dispose();
    copy.dispose();
  });

  it('executes registered RuleIR transform rules in batches through TransactionLog', () => {
    const engine = new ZenGridEngine<{ id: string; price: number; tax: number }>();
    engine.dataPlane.setPage(0, [
      { id: 'a', price: 100, tax: 0 },
      { id: 'b', price: 200, tax: 0 },
    ]);
    engine.registerRule({
      id: 'calc-tax',
      name: '10% tax',
      kind: 'transform',
      targetField: 'tax',
      expr: { op: 'mul', left: { op: 'field', name: 'price' }, right: { op: 'literal', value: 0.1 } },
    });
    const res = engine.runTransformRules(['a', 'b'], { origin: 'rule', actor: 'tax-rule' });
    expect(res.staged).toBe(2);
    expect(engine.getEffectiveValue('a', 'tax')).toBe(10);
    expect(engine.getEffectiveValue('b', 'tax')).toBe(20);
    engine.dispose();
  });
});
