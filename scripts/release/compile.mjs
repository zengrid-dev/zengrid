import { checkSamples } from './check-samples.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { copyFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { root } from './versions.mjs';

export function compile(cwd, target) {
  const framework = target.replace(/\d+$/, '');
  const angular = framework === 'angular';
  checkSamples(cwd, framework, false);
  const entry = framework === 'react' ? 'app.tsx' : 'app.ts';
  const examples = root + 'scripts/release/examples/';
  copyFileSync(examples + framework + entry.slice(3), join(cwd, entry));
  const files = [entry];
  if (framework !== 'js') {
    files.push('server.ts');
    copyFileSync(examples + framework + '-server.ts', join(cwd, 'server.ts'));
  }
  writeFileSync(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        experimentalDecorators: true,
        types: framework === 'vue' ? ['node'] : [],
        lib: ['ES2022', 'DOM', 'DOM.Iterable', 'ESNext.Disposable'],
        jsx: 'react-jsx',
        outDir: 'build',
      },
      angularCompilerOptions: { strictTemplates: true },
      files,
    })
  );
  execFileSync(join(cwd, 'node_modules/.bin', angular ? 'ngc' : 'tsc'), ['-p', 'tsconfig.json'], {
    cwd,
    stdio: 'inherit',
  });
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import assert from 'node:assert/strict';
    import {createRequire} from 'node:module';
    import {Zengrid} from '@zengrid/core';
    const require=createRequire(import.meta.url);
    assert.equal(Zengrid,require('@zengrid/core').Zengrid);
    assert.throws(()=>require.resolve('@zengrid/license'));
    assert.throws(()=>require.resolve('@zengrid/enterprise'));
    ${angular ? "await import('@angular/compiler');" : ''}
    ${framework !== 'js' ? "assert.equal(Zengrid,(await import('@zengrid/" + framework + "')).Zengrid);" : ''}
    ${['react', 'vue'].includes(framework) ? "assert.equal(Zengrid,require('@zengrid/" + framework + "').Zengrid);" : ''}
  `,
    ],
    { cwd, stdio: 'inherit' }
  );
  let html = '<html><head></head><body><div id="orders" style="height:320px"></div></body></html>';
  if (framework !== 'js') {
    html = execFileSync(process.execPath, ['build/server.js'], {
      cwd,
      encoding: 'utf8',
      timeout: 30000,
    }).split('HTML_START')[1];
    assert.ok(html && !html.includes('zg-cell '), 'Expected server markup without grid cells');
    assert.ok(html.includes(angular ? '__nghData__' : 'role="grid"'));
  }
  writeFileSync(
    join(cwd, 'index.html'),
    ('<!DOCTYPE html>' + html).replace('</body>', '<script type="module" src="/client.js"></script></body>')
  );
  writeFileSync(
    join(cwd, 'client.js'),
    (angular ? "import 'zone.js';\n" : '') + "import '@zengrid/core/styles.css';\nimport './build/app.js';\n"
  );
}
