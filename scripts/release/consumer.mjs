import { testGuides } from './test-guides.mjs';
import { rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { install, matrix } from './install.mjs';
import { compile } from './compile.mjs';
import { browserCheck } from './browser.mjs';
const [pm, target] = process.argv.slice(2);
assert.ok(['npm', 'pnpm'].includes(pm) && matrix.includes(target));
const cwd = await install(pm, target);
try {
  compile(cwd, target);
  await browserCheck(cwd, target);
  await testGuides(cwd, target.replace(/[0-9]+$/, ''));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
