// Compare manager churn with the previous release-all lifecycle for the same list updates.
import { createGridExtensions } from '../../packages/core/dist/index.cjs.js';
import assert from 'node:assert/strict';

const rounds = 10000;
function run(incremental) {
  const listeners = new Set();
  let attached = 0;
  let detached = 0;
  function manager() {
    return {
      attach() {
        attached++;
        listeners.add(this);
      },
      detach() {
        detached++;
        listeners.delete(this);
      },
    };
  }
  const retained = Array.from({ length: 32 }, manager);
  const inputs = [
    [...retained, manager()],
    [...retained, manager()],
  ];
  const effects = createGridExtensions({});
  const start = performance.now();
  for (let i = 0; i < rounds; i++) {
    if (!incremental) effects.dispose();
    effects.update(inputs[i % 2]);
  }
  effects.dispose();
  const ms = performance.now() - start;
  assert.equal(listeners.size, 0);
  assert.equal(attached, detached);
  assert.equal(attached, incremental ? retained.length + rounds : (retained.length + 1) * rounds);
  return { ms, attached, detached };
}

for (const incremental of [false, true]) {
  run(incremental);
  const results = Array.from({ length: 7 }, () => run(incremental)).sort((a, b) => a.ms - b.ms);
  console.log(incremental ? 'incremental' : 'release-all', rounds, 'updates, median of seven', results[3]);
}
