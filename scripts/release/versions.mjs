import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const order = ['shared', 'engine', 'core', 'angular', 'react'];
export const read = (path) => JSON.parse(readFileSync(root + path, 'utf8'));
export const manifests = Object.fromEntries(order.map((p) => [p, read('packages/' + p + '/package.json')]));
export const versions = Object.fromEntries(order.map((p) => [p, manifests[p].version]));
export function validate() {
  for (const [p, pkg] of Object.entries(manifests)) {
    assert.equal(pkg.name, '@zengrid/' + p);
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.equal(pkg.publishConfig.access, 'public');
    for (const key of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
      if (key.startsWith('@zengrid/')) assert.ok(order.includes(key.slice(9)), key);
    }
  }
  for (const name of ['angular', 'react']) {
    assert.equal(versions[name], versions.core);
    assert.equal(manifests[name].peerDependencies['@zengrid/core'], '>=' + versions.core);
  }
  assert.equal(manifests.angular.dependencies['@zengrid/core'], versions.core);
  assert.equal(manifests.angular.dependencies['@zengrid/shared'], versions.shared);
  if (process.env.GITHUB_REF_TYPE === 'tag') assert.equal(process.env.GITHUB_REF_NAME, 'v' + versions.core);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  validate();
  for (const { name, version } of Object.values(manifests)) {
    const res = await fetch('https://registry.npmjs.org/' + name.replace('/', '%2f'));
    if (res.status === 404) continue;
    assert.equal(res.status, 200, name);
    assert.ok(!(await res.json()).versions[version], name + '@' + version + ' already published');
  }
  console.log('Versions available', versions);
}
