import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { order, versions, manifests, root, releaseTag } from './versions.mjs';
import { matrix } from './install.mjs';
import { guide } from './guides.mjs';
import * as publisher from './publish.mjs';

const workflow = readFileSync(root + '.github/workflows/publish.yml', 'utf8');

test('Vue uses the matching Core version, CI jobs and packed consumer matrix', () => {
  assert.equal(versions.vue, versions.core);
  assert.equal(manifests.vue.peerDependencies['@zengrid/core'], '>=' + versions.core);
  assert.equal(order.at(-1), 'vue');
  assert.ok(matrix.includes('vue3'));
  assert.match(workflow, /package: \[.*\bvue\b/);
  assert.match(workflow, /target: \[.*\bvue3\b/);
  assert.match(workflow, /releaseTag\(/);
});

test('adding Vue to 1.7.0 preserves the published Core tag and blocks unrelated uploads', () => {
  if (versions.core !== '1.7.0') return;
  assert.equal(releaseTag('branch', 'release-1.7'), 'vue-v1.7.0');
  assert.throws(() => releaseTag('tag', 'v1.7.0'));
  const items = order.map(name => ({ manifest: manifests[name] }));
  publisher.checkScope(items.slice(-1));
  publisher.checkScope([]);
  for (const item of items.slice(0, -1)) {
    assert.throws(() => publisher.checkScope([item]), /only Vue/);
  }
});

test('both Vue guides install the public wrapper and the paid one activates a manager', () => {
  for (const paid of [false, true]) {
    const md = guide('vue', paid, { version: '0.3.0', coreVersion: versions.core, sharedVersion: versions.shared });
    assert.ok(md.includes('@zengrid/vue@' + versions.core));
    assert.match(md, /from '@zengrid\/vue'/);
    assert.equal(md.includes('activateEnterprise('), paid);
    assert.equal(md.includes('changeHighlight()'), paid);
    assert.doesNotMatch(md, /\.\.\/zengrid\/|workspace:/);
  }
});
