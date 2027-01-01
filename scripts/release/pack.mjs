import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { root, order, versions, manifests, validate } from './versions.mjs';

validate();
const out = join(root, 'dist/release');
mkdirSync(out, { recursive: true });
const packages = [];
for (const name of order) {
  const wrapper = ['angular', 'react'].includes(name);
  const cwd = join(root, wrapper ? 'dist' : 'packages', name);
  execFileSync(wrapper ? 'npm' : 'pnpm', ['pack', '--pack-destination', out], { cwd, stdio: 'pipe' });
  const file = 'zengrid-' + name + '-' + versions[name] + '.tgz';
  const archive = join(out, file);
  const tar = (...args) => execFileSync('tar', args, { encoding: 'utf8' });
  const manifest = JSON.parse(tar('-xOf', archive, 'package/package.json'));
  assert.equal(manifest.version, versions[name]);
  assert.equal(manifest.name, '@zengrid/' + name);
  assert.ok(!manifest.private);
  assert.deepEqual(manifest.repository, manifests[name].repository);
  const entries = tar('-tf', archive).split('\n');
  const check = (value) => {
    if (typeof value === 'object') return Object.values(value).forEach(check);
    if (!value.includes('*')) assert.ok(entries.includes(value.replace(/^\.\//, 'package/')), value);
  };
  check(manifest.exports);
  for (const [dep, version] of Object.entries(manifest.dependencies ?? {})) {
    if (dep.startsWith('@zengrid/')) assert.equal(version, versions[dep.slice(9)], dep);
  }
  assert.doesNotMatch(JSON.stringify(manifest), /workspace:|link:|file:|@zengrid\/(enterprise|license)/);
  for (const entry of entries.filter((f) => /\/package\.json$/.test(f))) {
    if (entry !== 'package/package.json')
      assert.doesNotMatch(tar('-xOf', archive, entry), /workspace:|link:|file:/);
  }
  packages.push({
    file,
    manifest,
    integrity: 'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64'),
  });
}
writeFileSync(join(out, 'packages.json'), JSON.stringify(packages, null, 2) + '\n');
console.log(packages.map((p) => p.file));
