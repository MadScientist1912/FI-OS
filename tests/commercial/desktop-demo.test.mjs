import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { canOpenDemo, trustedDemoUrl, demoAssetPath } = require('../../apps/desktop/demo-policy.cjs');

test('only a preview with bundled synthetic assets can open the offline sample', () => {
  assert.equal(canOpenDemo({ channel: 'preview' }, true), true);
  for (const channel of ['stable', undefined, 'managed', 'production']) assert.equal(canOpenDemo({ channel }, true), false);
  assert.equal(canOpenDemo({ channel: 'preview' }, false), false);
});
test('sample navigation is limited to the packaged custom origin', () => {
  assert.equal(trustedDemoUrl('fios-demo://app/dashboard/'), true);
  for (const url of ['https://example.com', 'http://127.0.0.1:3108', 'file:///C:/Windows', 'fios-demo://other/dashboard', 'fios-demo://user@app/dashboard', 'javascript:alert(1)']) assert.equal(trustedDemoUrl(url), false);
});
test('only allowlisted static assets can be read; managed APIs and filesystem escapes fail closed', () => {
  const assets = new Set(['dashboard/index.html', '_next/static/app.js', 'api/v1/workspaces/index.html']);
  assert.equal(demoAssetPath('fios-demo://app/dashboard/?_rsc=abc', assets), 'dashboard/index.html');
  assert.equal(demoAssetPath('fios-demo://app/_next/static/app.js', assets), '_next/static/app.js');
  for (const url of ['fios-demo://app/api/v1/workspaces/', 'fios-demo://app/%2e%2e%2fprivate.key', 'fios-demo://app/%5cWindows', 'fios-demo://app/%00private', 'fios-demo://app/unknown', 'fios-demo://app/%XX', 'fios-demo://other/dashboard/']) assert.equal(demoAssetPath(url, assets), null);
});
