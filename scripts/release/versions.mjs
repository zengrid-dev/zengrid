import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const wrappers = ['angular', 'react', 'vue'];
export const order = ['shared', 'engine', 'core', ...wrappers];
export const read = (path) => JSON.parse(readFileSync(root + path, 'utf8'));
export const manifests = Object.fromEntries(
  order.map((p) => [p, read('packages/' + p + '/package.json')])
);
export const versions = Object.fromEntries(order.map((p) => [p, manifests[p].version]));
// The Core 1.7.0 tag is immutable. Vue joined after the other five packages shipped.
export const vueSupplement = versions.core === '1.7.0';
export const publicationTag = vueSupplement ? 'vue-v' + versions.vue : 'v' + versions.core;
export function releaseTag(type, name) {
  const tag = publicationTag;
  const branch = 'release-' + versions.core.split('.').slice(0, 2).join('.');
  assert.ok(type === 'branch' || type === 'tag', 'A release ref is required');
  assert.equal(name, type === 'tag' ? tag : branch, 'Release ref must match the Core version');
  return tag;
}

export function validate() {
  for (const [p, pkg] of Object.entries(manifests)) {
    assert.equal(pkg.name, '@zengrid/' + p);
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.equal(pkg.publishConfig.access, 'public');
    assert.equal(pkg.repository?.url, 'https://github.com/zengrid-dev/zengrid.git');
    assert.equal(pkg.repository.directory, 'packages/' + p);
    for (const key of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
      if (key.startsWith('@zengrid/')) assert.ok(order.includes(key.slice(9)), key);
    }
  }
  for (const name of wrappers) {
    assert.equal(versions[name], versions.core);
    assert.equal(manifests[name].peerDependencies['@zengrid/core'], '>=' + versions.core);
  }
  assert.equal(manifests.angular.dependencies['@zengrid/core'], versions.core);
  assert.equal(manifests.angular.dependencies['@zengrid/shared'], versions.shared);
  if (process.env.GITHUB_REF_TYPE)
    releaseTag(process.env.GITHUB_REF_TYPE, process.env.GITHUB_REF_NAME);
}

export const registry = 'https://registry.npmjs.org/';

export async function publishedVersion({ name, version }, query = fetch) {
  const url = registry + name.replace('/', '%2f') + '/' + version;
  const response = await query(url, { signal: AbortSignal.timeout(30000) });
  if (response.status === 404) return null;
  assert.equal(
    response.status,
    200,
    'Cannot check ' + name + ' on npm (HTTP ' + response.status + ')'
  );
  const existing = await response.json();
  assert.equal(existing.name, name);
  assert.equal(existing.version, version);
  return existing;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  validate();
  for (const manifest of Object.values(manifests)) {
    assert.equal(
      await publishedVersion(manifest),
      null,
      manifest.name + '@' + manifest.version + ' already published'
    );
  }
  console.log('Versions available', versions);
}
