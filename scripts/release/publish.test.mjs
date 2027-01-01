import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publish, pendingArchives } from './publish.mjs';
import { order, versions, root, releaseTag, manifests, vueSupplement } from './versions.mjs';

const workflow = readFileSync(root + '.github/workflows/publish.yml', 'utf8');
const branch = 'release-' + versions.core.split('.').slice(0, 2).join('.');
const tag = releaseTag('branch', branch);
const items = order.map((pkg) => ({
  manifest: { name: '@zengrid/' + pkg, version: versions[pkg] },
  integrity: 'sha512-' + pkg,
  file: 'zengrid-' + pkg + '-' + versions[pkg] + '.tgz',
}));
const digest = 'a'.repeat(64);
const env = {
  GITHUB_REF_TYPE: 'branch',
  GITHUB_REF_NAME: branch,
  ZENGRID_CERTIFIED_RELEASE: digest,
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.invalid',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'test-only',
};
const missing = () => new Response(null, { status: 404 });
const unclaimedVersion = (url) => {
  const path = new URL(url).pathname.slice(1);
  return path.includes('/') ? missing() : Response.json({ name: decodeURIComponent(path) });
};
const found = ({ manifest, integrity }) =>
  Response.json({ name: manifest.name, version: manifest.version, dist: { integrity } });

test('release pushes run the consumers and publish under the correct tag, never the branch name', () => {
  assert.ok(workflow.includes("branches: ['" + branch + "']"));
  assert.match(
    workflow,
    /publish:\s+concurrency: zengrid-public-release\s+needs: \[consumers, unit\]/
  );
  assert.match(workflow, /environment: commercial-certification/);
  assert.match(workflow, /gh release create "\$tag" --target "\$GITHUB_SHA"/);
  assert.doesNotMatch(workflow, /gh release create "\$GITHUB_REF_NAME"/);
});

test('only the matching release branch or exact version tag may publish', () => {
  assert.equal(releaseTag('branch', branch), tag);
  assert.equal(releaseTag('tag', tag), tag);
  for (const name of [undefined, 'main', 'release/1.7', branch + '-test', 'release-1.70', tag]) {
    assert.throws(() => releaseTag('branch', name));
  }
  assert.throws(() => releaseTag('tag', tag + '.1'));
  assert.throws(() => releaseTag(undefined, branch));
});

test('all partial uploads resume in dependency order using OIDC without an npm token', async () => {
  for (let mask = 0; mask < 2 ** items.length; mask++) {
    const commands = [];
    const pending = items.filter((_, i) => !(mask & (1 << i)));
    const query = (url) => {
      if (!new URL(url).pathname.slice(1).includes('/')) return unclaimedVersion(url);
      const index = items.findIndex(
        ({ manifest: m }) =>
          decodeURIComponent(url) === 'https://registry.npmjs.org/' + m.name + '/' + m.version
      );
      assert.ok(index >= 0);
      return mask & (1 << index) ? found(items[index]) : missing();
    };
    assert.deepEqual(await pendingArchives(items, query), pending);
    const run = () => publish({ env, items, digest, query, npm: (args) => commands.push(args) });
    if (vueSupplement && pending.some(({ manifest }) => manifest.name !== '@zengrid/vue')) {
      await assert.rejects(run(), /only Vue/);
      assert.deepEqual(commands, []);
      continue;
    }
    await run();
    assert.deepEqual(
      commands.map(([op, path]) => [op, path]),
      pending.map(({ file }) => ['publish', 'dist/release/' + file])
    );
    for (const args of commands)
      assert.ok(args.includes('--ignore-scripts') && args.includes('public'));
  }
});

test('a mismatch or registry error on the last package prevents even the first upload', async () => {
  for (const bad of [
    () => found({ ...items.at(-1), integrity: 'other' }),
    () => found(items[0]),
    () => new Response(null, { status: 503 }),
    () => new Response('invalid'),
  ]) {
    const commands = [];
    const query = (url) => (url.includes('vue') ? bad() : missing());
    await assert.rejects(
      publish({ env, items, digest, query, npm: (args) => commands.push(args) })
    );
    assert.deepEqual(commands, []);
  }
});

test('missing or rejected npm credentials and missing certification stop publication', async () => {
  const commands = [];
  const npm = (args) => {
    commands.push(args[0]);
    throw Error('unauthorized');
  };
  const run = (overrides) =>
    publish({ env: { ...env, ...overrides }, items: [items.at(-1)], digest, query: unclaimedVersion, npm });
  await assert.rejects(run({ ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' }), /id-token/);
  await assert.rejects(run({ ACTIONS_ID_TOKEN_REQUEST_URL: '' }), /id-token/);
  await assert.rejects(run({ ZENGRID_CERTIFIED_RELEASE: '' }), /certification/);
  await assert.rejects(run({ GITHUB_REF_NAME: 'main' }));
  assert.deepEqual(commands, []);
  await assert.rejects(run({}), /unauthorized/);
  assert.deepEqual(commands, ['publish']);
});

test('the consumer runner has Chromium, Firefox and WebKit downloads for the locked Playwright', () => {
  const job = workflow.split('  consumers:')[1].split('  publish:')[0];
  const os = /runs-on: ubuntu-(\S+)/.exec(job)?.[1];
  const plan = execFileSync(
    process.execPath,
    [
      fileURLToPath(import.meta.resolve('@playwright/test/cli')),
      'install',
      '--dry-run',
      'chromium',
      'firefox',
      'webkit',
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, PLAYWRIGHT_HOST_PLATFORM_OVERRIDE: 'ubuntu' + os + '-x64' },
    }
  );
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    const section = plan.split('browser: ' + engine + ' ')[1]?.split('browser:')[0];
    assert.match(section ?? '', /Download url:/, 'No ' + engine + ' for ubuntu-' + os);
  }
});

test('only the protected job can request OIDC and the package manifests identify this repository', () => {
  const [checks, publishing] = workflow.split('  publish:');
  assert.doesNotMatch(checks, /id-token: write/);
  assert.match(publishing, /id-token: write/);
  assert.doesNotMatch(publishing, /NODE_AUTH_TOKEN|NPM_TOKEN/);
  for (const [name, pkg] of Object.entries(manifests)) {
    assert.equal(pkg.repository?.url, 'https://github.com/zengrid-dev/zengrid.git', name);
    assert.equal(pkg.repository?.directory, 'packages/' + name);
  }
});

test('first publication waits for the approved archive and rejects timeouts or different bytes', async () => {
  const item = items.at(-1);
  for (const scenario of ['match', 'conflict', 'timeout']) {
    let delays = 0;
    const commands = [];
    const query = () =>
      delays === 0 || scenario === 'timeout'
        ? missing()
        : found(scenario === 'match' ? item : { ...item, integrity: 'other' });
    const attempt = publish({
      env,
      items: [item],
      digest,
      query,
      npm: (args) => commands.push(args),
      delay: async () => {
        delays++;
      },
    });
    if (scenario === 'match') await attempt;
    else await assert.rejects(attempt, scenario === 'conflict' ? /differs/ : /Timed out/);
    assert.ok(delays > 0 && delays <= 120);
    assert.deepEqual(commands, []);
  }
});

test('a first upload completed after preflight is checked and never uploaded twice', async () => {
  const item = items.at(-1);
  const { name, version } = item.manifest;
  const commands = [];
  const query = (url) =>
    url.endsWith('/' + version)
      ? missing()
      : Response.json({ name, versions: { [version]: { dist: { integrity: item.integrity } } } });
  await publish({ env, items: [item], digest, query, npm: (args) => commands.push(args) });
  assert.deepEqual(commands, []);
});
