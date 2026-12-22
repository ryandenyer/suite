import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { packAddon } from '../../../scripts/editor/pack-addon.mjs';
import { readAddon } from '../../../src/editor/server/store/addons.js';
import { runAddonScript } from '../../../src/editor/ui/addons.js';

test('the package is reproducible, valid and loads', async () => {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const [a, b] = [await packAddon(dir), await packAddon(dir)];
  assert.deepEqual(a.bytes, b.bytes);
  const r = readAddon(Buffer.from(a.bytes));
  assert.equal(r.manifest.id, 'schneider-dali-gateway');
  assert.equal(typeof runAddonScript(r.script, r.manifest.id).mount, 'function');
});
