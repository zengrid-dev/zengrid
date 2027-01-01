import { ZenGridEngine } from '../index';

function fresh() {
  const engine = new ZenGridEngine<{ id: string; qty: number }>({
    schema: {
      primaryKey: 'id',
      columns: [
        { field: 'id', type: 'string' },
        { field: 'qty', type: 'number' },
      ],
    },
  });
  engine.dataPlane.setRow(0, { id: 'order', qty: 0 });
  return engine;
}

function change(engine: ReturnType<typeof fresh>, qty: number) {
  return engine.propose([{ rowId: 'order', field: 'qty', proposedValue: qty }], {
    origin: 'human',
    actor: 'user',
  });
}

it('matches an uninterrupted session through 500 seeded edits, undos, redos and replacements', () => {
  let seed = 42;
  let current = fresh();
  const oracle = fresh();
  for (let i = 1; i <= 500; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const action = seed % 7;
    if (action === 0) {
      const next = fresh();
      next.restore(current.serialize());
      const old = current.tx;
      current.dispose();
      next.tx.resumeHistory(old);
      current = next;
    } else if (action <= 2) {
      const method = action === 1 ? 'undo' : 'redo';
      expect(current.tx[method]()).toEqual(oracle.tx[method]());
    } else {
      expect(change(current, i).batchId).toBe(change(oracle, i).batchId);
    }
    expect(current.getEffectiveValue('order', 'qty')).toBe(oracle.getEffectiveValue('order', 'qty'));
    expect(current.tx.currentRevision).toBe(oracle.tx.currentRevision);
    expect(current.tx.undoRedo.history().length).toBe(oracle.tx.undoRedo.history().length);
  }
  current.dispose();
  oracle.dispose();
});

it('transfers checkpoints exactly once and rejects live, used or disposed destinations', () => {
  const before = fresh();
  change(before, 11);
  const checkpoint = before.createCheckpoint('saved');
  change(before, 12);
  const after = fresh();
  after.restore(before.serialize());
  expect(() => after.tx.resumeHistory(before.tx)).toThrow();
  before.dispose();
  const used = fresh();
  change(used, 9);
  expect(() => used.tx.resumeHistory(before.tx)).toThrow();
  used.dispose();
  expect(() => used.tx.resumeHistory(before.tx)).toThrow();
  after.tx.resumeHistory(before.tx);
  after.tx.restoreCheckpoint(checkpoint.id);
  expect(after.getEffectiveValue('order', 'qty')).toBe(11);
  const another = fresh();
  expect(() => another.tx.resumeHistory(before.tx)).toThrow();
  another.dispose();
  after.dispose();
});
