import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { order, versions } from './versions.mjs';
import { verifyArchives, requireCertification } from './archives.mjs';

const bytes = Buffer.from('fixture');
const archives = order.map((name) => ({
  manifest: { name: '@zengrid/' + name, version: versions[name] },
  file: 'zengrid-' + name + '-' + versions[name] + '.tgz',
  integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'),
}));
const sha = 'f'.repeat(40);
const checked = (items, revision = sha) => verifyArchives(items, revision, () => bytes);
test('only the ordered Community archives with matching versions may be published', () => {
  const digest = checked(archives);
  assert.equal(checked(archives), digest);
  assert.notEqual(checked(archives, '0'.repeat(40)), digest);
  assert.throws(() => checked(archives.slice(0, -1)));
  assert.throws(() => checked(archives.toReversed()));
  for (const change of [
    { file: '../a.tgz' },
    { manifest: { name: '@zengrid/enterprise' } },
    { integrity: 'wrong' },
  ]) {
    assert.throws(() => checked([{ ...archives[0], ...change }, ...archives.slice(1)]));
  }
});
test('an absent, stale or malformed private certification blocks the release', () => {
  const current = checked(archives);
  for (const cert of ['', undefined, 'ok', checked(archives, '0'.repeat(40))]) {
    assert.throws(() => requireCertification(current, cert));
  }
  requireCertification(current, current);
});
