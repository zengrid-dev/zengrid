import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../../../dist/vue/', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8');

test('consumers only need declared peers to resolve the Vue declarations', () => {
  const manifest = JSON.parse(read('package.json'));
  const peers = new Set(Object.keys(manifest.peerDependencies));
  assert.ok(read(manifest.types).length > 0);
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.d.ts')) continue;
    for (const [, specifier] of read(file).matchAll(/(?:from\s+|import\()["']([^"']+)["']/g)) {
      if (specifier.startsWith('.')) continue;
      assert.ok(peers.has(specifier), file + ' imports ' + specifier);
    }
  }
});

test('the CommonJS and ESM entry points include usable source maps', () => {
  const { main, module } = JSON.parse(read('package.json'));
  for (const entry of [main, module]) {
    const mapName = entry.split('/').pop() + '.map';
    assert.ok(read(entry).includes('sourceMappingURL=' + mapName), entry);
    const map = JSON.parse(read(mapName));
    assert.ok(map.mappings.length > 0);
    assert.ok(map.sourcesContent?.every((source) => source?.length > 0), mapName);
    assert.ok(map.sources.some(path => path.endsWith('ZenGrid.ts')));
  }
});

test('the Vue 3.5.0 peer accepts the single-parameter ShallowRef declaration', async () => {
  const { default: ts } = await import('typescript');
  let count = 0;
  function visit(node) {
    if ((ts.isTypeReferenceNode(node) || ts.isImportTypeNode(node)) &&
        (node.typeName ?? node.qualifier)?.getText() === 'ShallowRef') {
      count++;
      assert.equal(node.typeArguments.length, 1, node.getText());
    }
    ts.forEachChild(node, visit);
  }
  for (const file of readdirSync(root, { recursive: true })) {
    if (file.endsWith('.d.ts')) visit(ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true));
  }
  assert.ok(count > 0);
});
