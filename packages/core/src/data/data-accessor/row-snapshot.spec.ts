import { publishRowSnapshot, createRowSnapshot, prepareRowWrite } from './row-snapshot';

it('agrees with independent deep row copies under 2,000 seeded replacements, moves and edits', () => {
  const source = Array.from({ length: 37 }, (_, i) => [i, 0, -i]);
  const baseline = source.map((row) => row.slice());
  const rows = createRowSnapshot(source);
  const oracle = source.map((row) => row.slice());
  let seed = 314159;
  function next(n: number) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed % n;
  }
  for (let i = 0; i < 2000; i++) {
    const a = next(rows.length),
      b = next(rows.length);
    if (i % 5 === 0) {
      [rows[a], rows[b]] = [rows[b], rows[a]];
      [oracle[a], oracle[b]] = [oracle[b], oracle[a]];
    } else if (i % 7 === 0) {
      rows[a] = source[b];
      oracle[a] = source[b].slice();
    } else {
      prepareRowWrite(rows, a);
      const col = next(3);
      rows[a][col] = i;
      oracle[a][col] = i;
    }
    if (i % 100 === 99) {
      expect(rows).toEqual(oracle);
      expect(source).toEqual(baseline);
    }
  }
});

it('isolates duplicate and sparse inputs and keeps legacy rows writable in place', () => {
  const sparse: unknown[] = [];
  sparse[1_000_000] = 'last';
  const input = [sparse, sparse];
  const snapshot = createRowSnapshot(input);
  prepareRowWrite(snapshot, 1);
  expect(Object.keys(snapshot[1])).toEqual(['1000000']);
  snapshot[1][1_000_000] = 'changed';
  expect(snapshot[0][1_000_000]).toBe('last');
  expect(snapshot[1].length).toBe(sparse.length);
  prepareRowWrite(input, 0);
  expect(input[0]).toBe(sparse);
});

it('detaches rows again on the first write after publishing edited data', () => {
  const rows = createRowSnapshot([[1]]);
  prepareRowWrite(rows, 0);
  rows[0][0] = 2;
  const published = publishRowSnapshot(rows);
  expect(published[0]).toBe(rows[0]);
  prepareRowWrite(rows, 0);
  rows[0][0] = 3;
  expect(published).toEqual([[2]]);
});
