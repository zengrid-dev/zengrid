import { AutofillManager } from '../autofill-manager';

describe('AutofillManager pattern & direction behavior', () => {
  const mgr = new AutofillManager();

  it('honors explicit pattern passed to fillWithPattern', () => {
    expect(mgr.fillWithPattern([10, 20], 5, { type: 'arithmetic', step: 5, confidence: 1 })).toEqual([
      10, 20, 25, 30, 35,
    ]);
    expect(mgr.fillWithPattern([2, 4], 5, { type: 'geometric', ratio: 3, confidence: 1 })).toEqual([
      2, 4, 12, 36, 108,
    ]);
    expect(mgr.fillWithPattern(['x', 'y'], 4, { type: 'constant', confidence: 1 })).toEqual([
      'x',
      'y',
      'y',
      'y',
    ]);
    expect(mgr.fillWithPattern(['a', 'b'], 5, { type: 'none', confidence: 0 })).toEqual([
      'a',
      'b',
      'a',
      'b',
      'a',
    ]);
  });

  it('supports up/left reversed fillRange directions', () => {
    expect(mgr.fillRange([4, 5], 5, 'up')).toEqual([1, 2, 3, 4, 5]);
    expect(mgr.fillRange([4, 5], 5, 'left')).toEqual([1, 2, 3, 4, 5]);
    expect(mgr.fillRange([1, 2], 5, 'down')).toEqual([1, 2, 3, 4, 5]);
    expect(mgr.fillRange([1, 2], 5, 'right')).toEqual([1, 2, 3, 4, 5]);
  });
});
