import { PatchOverlay, encodeRowKey } from '../index';

describe('PatchOverlay', () => {
  it('stores sparse patches, filters, bulk accepts/rejects, and serializes', () => {
    const overlay = new PatchOverlay();
    const rk1 = encodeRowKey(['t1', 1]);
    const rk2 = encodeRowKey(['t1', 2]);

    overlay.set({
      rowId: ['t1', 1], rowKey: rk1, field: 'salary',
      baseValue: 100, proposedValue: 110,
      origin: 'ai', actor: 'agent', confidence: 0.97,
      status: 'pending', baseVersion: 1, batchId: 'b1', timestamp: 1,
    });
    overlay.set({
      rowId: ['t1', 2], rowKey: rk2, field: 'salary',
      baseValue: 200, proposedValue: 220,
      origin: 'ai', actor: 'agent', confidence: 0.6,
      status: 'pending', baseVersion: 1, batchId: 'b1', timestamp: 2,
    });

    expect(overlay.getEffectiveValue(['t1', 1], 'salary', 100)).toBe(110);
    expect(overlay.acceptByConfidence(0.95, 'reviewer')).toBe(1);
    expect(overlay.get(['t1', 1], 'salary')?.status).toBe('accepted');
    expect(overlay.get(['t1', 2], 'salary')?.status).toBe('pending');
    expect(overlay.list({ status: 'accepted' })).toHaveLength(1);

    const snapshot = overlay.serialize();
    const restored = new PatchOverlay();
    restored.restore(snapshot);
    expect(restored.getStats()).toEqual(overlay.getStats());

    expect(restored.rejectBatch('b1', 'rev')).toBe(2);
    expect(restored.getEffectiveValue(['t1', 1], 'salary', 100)).toBe(100);
  });

  it('rejects prototype-polluting field names', () => {
    const overlay = new PatchOverlay();
    expect(() =>
      overlay.set({
        rowId: 1, rowKey: encodeRowKey(1), field: '__proto__',
        baseValue: 0, proposedValue: 1, origin: 'human', actor: 'u',
        status: 'pending', batchId: 'b', timestamp: 1,
      })
    ).toThrow(TypeError);
  });
});
