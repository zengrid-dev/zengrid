import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { release, requireCertification } from './archives.mjs';
import { validate, root, releaseTag, publishedVersion, registry } from './versions.mjs';

// Check the complete set before writing anything. Only an exact tarball match
// is safe to skip after a partial publish or a repeated release event.
export async function pendingArchives(items, query = fetch) {
  const pending = [];
  for (const item of items) {
    const { name, version } = item.manifest;
    const existing = await publishedVersion(item.manifest, query);
    if (!existing) {
      pending.push(item);
      continue;
    }
    assert.equal(
      existing.dist?.integrity,
      item.integrity,
      name + '@' + version + ' differs on npm. Bump its version.'
    );
  }
  return pending;
}

export async function publish({ env, items, digest, query, npm }) {
  releaseTag(env.GITHUB_REF_TYPE, env.GITHUB_REF_NAME);
  requireCertification(digest, env.ZENGRID_CERTIFIED_RELEASE);
  const pending = await pendingArchives(items, query);
  if (!pending.length) return;
  assert.ok(
    env.NODE_AUTH_TOKEN?.trim(),
    'Set NPM_TOKEN in the commercial-certification environment'
  );
  npm(['whoami', '--registry', registry]);
  for (const { file } of pending) {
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
