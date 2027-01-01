import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { order, versions, root, read } from './versions.mjs';

export function verifyArchives(items, revision, load) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  assert.equal(items.length, order.length);
  for (const [index, name] of order.entries()) {
    const { file, integrity, manifest } = items[index];
    assert.equal(file, 'zengrid-' + name + '-' + versions[name] + '.tgz');
    assert.equal(manifest.name, '@zengrid/' + name);
    assert.equal(manifest.version, versions[name]);
    assert.equal('sha512-' + createHash('sha512').update(load(file)).digest('base64'), integrity);
  }
  return createHash('sha256').update(JSON.stringify({ revision, items })).digest('hex');
}

export function release(revision) {
  const items = read('dist/release/packages.json');
  const digest = verifyArchives(items, revision, (file) => readFileSync(root + 'dist/release/' + file));
  return { items, digest };
}

export function requireCertification(digest, approved) {
  assert.match(approved ?? '', /^[0-9a-f]{64}$/, 'Private certification required');
  assert.equal(approved, digest, 'Certification does not match this revision and package set');
}
