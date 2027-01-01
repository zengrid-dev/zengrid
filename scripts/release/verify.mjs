import { execFileSync } from 'node:child_process';
import { pendingArchives, checkScope } from './publish.mjs';
import { root, order, read, validate } from './versions.mjs';

function run(cmd, ...args) {
  execFileSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NX_DAEMON: 'false' },
  });
}
run('node', 'scripts/release/inventory.mjs', '--community');
validate();
run('node', '--test', ...['archives', 'guides', 'publish', 'vue'].map(name => 'scripts/release/' + name + '.test.mjs'));
for (const config of [
  'shared/tsconfig.pure',
  'engine/tsconfig.pure',
  'engine/tsconfig',
  'core/tsconfig',
  'angular/tsconfig.lib',
  'react/tsconfig.lib',
  'vue/tsconfig.lib',
]) {
  run('pnpm', 'exec', 'tsc', '--noEmit', '-p', 'packages/' + config + '.json');
}
// GitHub runs these suites in separate required jobs while the packages build.
for (const name of process.argv.includes('--pack-only') ? [] : order) {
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
  'shared,engine,core,@zengrid/angular,react,vue',
  '--skip-nx-cache',
  '--parallel=1'
);
run('node', '--test', 'packages/vue/contracts/package.test.mjs');
run('node', 'scripts/release/pack.mjs');
const pending = await pendingArchives(read('dist/release/packages.json'));
checkScope(pending);
console.log(
  'Pending npm uploads',
  pending.map((pkg) => pkg.file)
);
