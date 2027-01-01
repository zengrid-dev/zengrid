// Serve only the five verified tarballs. External dependencies still come from npm.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { root, read, order } from './versions.mjs';

export async function registry() {
  const archives = read('dist/release/packages.json');
  assert.deepEqual(
    archives.map((a) => a.manifest.name),
    order.map((p) => '@zengrid/' + p)
  );
  const files = new Map();
  for (const { file, integrity } of archives) {
    const bytes = readFileSync(root + 'dist/release/' + file);
    assert.equal('sha512-' + createHash('sha512').update(bytes).digest('base64'), integrity);
    files.set(file, bytes);
  }
  const server = createServer((req, res) => {
    const key = decodeURIComponent(req.url.slice(1));
    if (files.has(key)) return res.end(files.get(key));
    const pkg = archives.find((a) => a.manifest.name === key);
    if (!pkg) return res.writeHead(404).end('unknown package');
    const { manifest, file, integrity } = pkg;
    res.setHeader('content-type', 'application/json');
    const dist = { tarball: url + file, integrity };
    res.end(
      JSON.stringify({
        name: key,
        'dist-tags': { latest: manifest.version },
        versions: { [manifest.version]: { ...manifest, dist } },
      })
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  return { url, close: () => server.close() };
}
