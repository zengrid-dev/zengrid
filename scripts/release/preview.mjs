import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { root } from './versions.mjs';

// Publish bindings and guide links only. Keep the evidence with private file paths local.
export function updatePreview(versions, matrix, catalog, site) {
  const capabilities = matrix.map(({ pkg, name, api, inputs, status, documentation }) => ({
    package: '@zengrid/' + pkg,
    name,
    api,
    inputs,
    status,
    guide: '/' + documentation.slice(site.length, -4) + '/',
  }));
  const guides = catalog.map(({ path, tier, capability, status }) => ({
    url: '/' + path.slice(0, -4) + '/',
    tier,
    capability,
    status,
  }));
  const preview = { versions, capabilities, guides };
  for (const [target, data] of [
    ['public/framework-compatibility.json', preview],
    ['src/config/preview.json', versions],
  ]) {
    const path = resolve(root, '../zengrid-website', target);
    const contents = JSON.stringify(data, null, 2) + '\n';
    if (process.argv.includes('--write')) writeFileSync(path, contents);
    else assert.equal(readFileSync(path, 'utf8'), contents, 'Stale ' + target);
  }
  for (const platform of ['react', 'angular']) {
    const setup = readFileSync(resolve(root, site, 'guides/' + platform + '-data-grid.mdx'), 'utf8');
    const install =
      'npm install --save-exact @zengrid/core@' +
      versions.core +
      ' @zengrid/' +
      platform +
      '@' +
      versions[platform];
    assert.ok(setup.includes(install), 'Stale ' + platform + ' quick start');
  }
}
