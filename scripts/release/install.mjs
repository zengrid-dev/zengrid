import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { versions } from './versions.mjs';
import { registry } from './registry.mjs';

export const matrix = ['js', 'angular18', 'angular19', 'angular20', 'angular21', 'react18', 'react19', 'vue3'];
function packages(target, pm) {
  const packages = ['@zengrid/core@' + versions.core];
  const v = Number(target.slice(-2));
  if (target.startsWith('angular')) {
    packages.push(
      '@zengrid/angular@' + versions.angular,
      'rxjs@7',
      'zone.js@0.' + (v === 18 ? 14 : 15),
      ...['common', 'core', 'forms', 'platform-browser', 'platform-server', 'compiler', 'compiler-cli'].map(
        (p) => '@angular/' + p + '@' + v
      )
    );
  }
  if (target === 'vue3') {
    const vue = pm === 'npm' ? 'vue@3.5.0' : 'vue@^3.5.0';
    packages.push('@zengrid/vue@' + versions.vue, vue, '@types/node@22');
  }
  if (target.startsWith('react')) {
    packages.push(
      '@zengrid/react@' + versions.react,
      ...['react', 'react-dom', '@types/react', '@types/react-dom'].map((p) => p + '@' + v)
    );
  }
  packages.push(
    'typescript@' + (v === 18 && target.startsWith('angular') ? '5.5' : v === 19 ? '5.8' : '5.9')
  );
  return packages;
}

export async function install(pm, target, extras = []) {
  const reg = await registry();
  const cwd = mkdtempSync(join(tmpdir(), 'zengrid-' + target + '-'));
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'orders', private: true, type: 'module' }));
  writeFileSync(join(cwd, '.npmrc'), '@zengrid:registry=' + reg.url + '\n');
  const log = join(cwd, 'install.log');
  try {
    const args = [
      pm === 'npm' ? 'install' : 'add',
      '--ignore-scripts',
      '--save-exact',
      ...packages(target, pm),
      ...extras,
    ];
    console.log(cwd, pm, args.slice(0, 5).join(' '));
    const child = spawn(pm, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        npm_config_audit: 'false',
        npm_config_fund: 'false',
        npm_config_fetch_retries: '1',
      },
    });
    const chunks = [];
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => chunks.push(d));
    const [code] = await once(child, 'exit');
    writeFileSync(log, Buffer.concat(chunks));
    if (code) throw new Error(readFileSync(log, 'utf8').slice(-1800));
    return cwd;
  } catch (error) {
    rmSync(cwd, { recursive: true, force: true });
    throw error;
  } finally {
    reg.close();
  }
}
