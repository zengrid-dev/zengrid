import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installationNotice } from './guides.mjs';

test('versioned installation commands lose the preview warning when the site adopts Core', () => {
  const current = installationNotice('1.7.0', '1.7.0');
  assert.match(current, /All installations/);
  assert.doesNotMatch(current, /preview|candidate|after publication/);
  assert.match(installationNotice('1.6.0', '1.7.0'), /Release preview/);
});
