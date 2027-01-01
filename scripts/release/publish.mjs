import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { release, requireCertification } from './archives.mjs';
import { validate, root } from './versions.mjs';

validate();
assert.equal(process.env.GITHUB_REF_TYPE, 'tag');
const { items, digest } = release(process.env.GITHUB_SHA);
requireCertification(digest, process.env.ZENGRID_CERTIFIED_RELEASE);
for (const { file } of items) {
  execFileSync('npm', ['publish', 'dist/release/' + file, '--access', 'public', '--ignore-scripts'], {
    cwd: root,
    stdio: 'inherit',
  });
}
