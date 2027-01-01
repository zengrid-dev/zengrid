import { sample } from './samples.mjs';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

export function checkSamples(cwd, target, paid) {
  const platforms = target === 'js' ? ['javascript', 'typescript'] : [target];
  const files = [];
  for (const platform of platforms) {
    const ext = { react: 'tsx', angular: 'ts', javascript: 'js', typescript: 'ts' }[platform];
    const file = 'orders-' + platform + '.' + ext;
    writeFileSync(join(cwd, file), sample(platform, paid));
    if (ext === 'js') execFileSync(process.execPath, ['--check', file], { cwd });
    else files.push(file);
  }
  writeFileSync(
    join(cwd, 'orders.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        experimentalDecorators: true,
        types: [],
        lib: ['ES2022', 'DOM', 'DOM.Iterable', 'ESNext.Disposable'],
        jsx: 'react-jsx',
        outDir: 'guide',
      },
      angularCompilerOptions: { strictTemplates: true },
      files,
    })
  );
  execFileSync(join(cwd, 'node_modules/.bin', target === 'angular' ? 'ngc' : 'tsc'), ['-p', 'orders.json'], {
    cwd,
    stdio: 'inherit',
  });
}
