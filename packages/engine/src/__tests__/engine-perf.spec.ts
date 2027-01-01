import { ZenGridEngine } from '../index';

describe('Engine performance smoke', () => {
  it('stages 5,000 sparse patches over a 10M logical row plane quickly', () => {
    const engine = new ZenGridEngine<{ id: number; amount: number }>({
      pageSize: 256,
      maxPages: 16,
      rowCount: 10_000_000,
    });
    const start = performance.now();
    const proposals = Array.from({ length: 5000 }, (_, i) => ({
      rowId: i * 1999,
      field: 'amount',
      proposedValue: i * 1.5,
      confidence: 0.99,
    }));
    const res = engine.propose(proposals, { origin: 'ai', actor: 'bulk-agent' });
    const elapsedMs = performance.now() - start;

    expect(res.staged).toBe(5000);
    expect(engine.store.pendingCount.value).toBe(5000);
    expect(engine.dataPlane.getStats().cachedPages).toBe(0);
    expect(elapsedMs).toBeLessThan(2000);
    engine.dispose();
  });
});
