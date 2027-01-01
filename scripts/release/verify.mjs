import { execFileSync } from 'node:child_process';
import { root, order } from './versions.mjs';

function run(cmd, ...args) {
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, NX_DAEMON: 'false' } });
}
run('node', 'scripts/release/inventory.mjs', '--community');
run('node', 'scripts/release/versions.mjs');
run('node', '--test', 'scripts/release/archives.test.mjs');
for (const config of [
  'shared/tsconfig.pure',
  'engine/tsconfig.pure',
  'engine/tsconfig',
  'core/tsconfig',
  'angular/tsconfig.lib',
  'react/tsconfig.lib',
]) {
  run('pnpm', 'exec', 'tsc', '--noEmit', '-p', 'packages/' + config + '.json');
}
for (const name of order) {
  run('pnpm', 'exec', 'jest', '--runInBand', '--config', 'packages/' + name + '/jest.config.ts');
}
run(
  'pnpm',
  'exec',
  'nx',
  'run-many',
  '-t',
  'build',
  '-p',
  'shared,engine,core,@zengrid/angular,react',
  '--skip-nx-cache',
  '--parallel=1'
);
run('node', 'scripts/release/pack.mjs');
