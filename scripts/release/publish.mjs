import { setTimeout } from 'node:timers/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { release, requireCertification } from './archives.mjs';
import { validate, root, releaseTag, publishedVersion, registry, vueSupplement } from './versions.mjs';

function assertPublished(item, existing) {
  const { name, version } = item.manifest;
  assert.equal(
    existing.dist?.integrity,
    item.integrity,
    name + '@' + version + ' differs on npm. Bump its version.'
  );
}

// Check the complete set before writing anything. Only an exact tarball match
// is safe to skip after a partial publish or a repeated release event.
export async function pendingArchives(items, query = fetch) {
  const pending = [];
  for (const item of items) {
    const existing = await publishedVersion(item.manifest, query);
    if (!existing) {
      pending.push(item);
      continue;
    }
    assertPublished(item, existing);
  }
  return pending;
}

// npm only lets maintainers configure trusted publishing for existing names.
// A maintainer publishes the first tarball from this run with interactive 2FA.
// Keep dependents blocked until that exact upload is visible on the registry.
async function waitForInitialUpload(item, query, delay) {
  const { name, version } = item.manifest;
  const response = await query(registry + name.replace('/', '%2f'), {
    signal: AbortSignal.timeout(30000),
  });
  if (response.status === 200) {
    const metadata = await response.json();
    assert.equal(metadata.name, name);
    if (metadata.versions?.[version]) {
      assertPublished(item, metadata.versions[version]);
      return true;
    }
    return false;
  }
  assert.equal(response.status, 404, 'Cannot check package ' + name);
  console.log('Waiting for a maintainer to publish ' + item.file + ' from the community artifact');
  for (let attempt = 0; attempt < 90; attempt++) {
    await delay(10000);
    if (!(await pendingArchives([item], query)).length) return true;
  }
  throw Error('Timed out waiting for first publication of ' + name + '@' + version);
}

export function checkScope(pending) {
  if (vueSupplement) {
    for (const { manifest } of pending)
      assert.equal(manifest.name, '@zengrid/vue', 'The 1.7.0 supplement may publish only Vue');
  }
}

export async function publish({ env, items, digest, query = fetch, npm, delay = setTimeout }) {
  releaseTag(env.GITHUB_REF_TYPE, env.GITHUB_REF_NAME);
  requireCertification(digest, env.ZENGRID_CERTIFIED_RELEASE);
  const pending = await pendingArchives(items, query);
  checkScope(pending);
  if (!pending.length) return;
  assert.ok(
    env.ACTIONS_ID_TOKEN_REQUEST_URL && env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    'GitHub Actions id-token: write permission required for npm trusted publishing'
  );
  for (const item of pending) {
    if (await waitForInitialUpload(item, query, delay)) continue;
    const { file } = item;
    npm([
      'publish',
      'dist/release/' + file,
      '--registry',
      registry,
      '--access',
      'public',
      '--ignore-scripts',
    ]);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  validate();
  await publish({
    env: process.env,
    ...release(process.env.GITHUB_SHA),
    npm: (args) => execFileSync('npm', args, { cwd: root, stdio: 'inherit' }),
  });
}
