import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { zipSync, strToU8 } from 'fflate';
import { createAddonStore } from '../../src/editor/server/store/addons.js';
import { addonRoutes } from '../../src/editor/server/routes/addons.js';
import { format } from '../../src/shared/core/i18n.js';
import { runAddonScript, createAddons } from '../../src/editor/ui/addons.js';

const manifest = { api: 1, id: 'demo', name: 'Demo', version: '1.0.0', maker: 'M-0064', devices: [{ application: 'M-0064_A-7312-40', text: 'Demo device' }], tab: { title: 'Demo', icon: 'puzzle' } };
const pack = (m = {}, script = 'module.exports = { mount() {} };') => zipSync({ 'addon.json': strToU8(JSON.stringify({ ...manifest, ...m })), 'addon.js': strToU8(script) });

async function serve(t, enabled = true) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-addon-'));
  const app = express();
  app.use((req, res, next) => { req.t = (text, params) => format(text, params); next(); });
  addonRoutes(app, { store: createAddonStore({ dataDir, enabled, log() {} }) });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const call = async (method, url, bytes, sha256) => {
    let body;
    if (bytes) { body = new FormData(); if (sha256) body.append('sha256', sha256); body.append('file', new Blob([bytes]), 'x.suiteapp'); }
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/addons${url}`, { method, body });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { }
    return { status: r.status, text, json };
  };
  return { call, dir: path.join(dataDir, 'editor', 'addons') };
}

test('install, list, load, update and remove', async (t) => {
  const { call, dir } = await serve(t);
  const a = await call('POST', '/inspect', pack());
  assert.equal(a.status, 200); assert.equal(a.json.installed, null); assert.equal(fs.existsSync(dir), false);
  assert.equal((await call('POST', '', pack(), a.json.sha256)).status, 200);
  assert.deepEqual((await call('GET', '')).json.items.map((x) => [x.id, x.version]), [['demo', '1.0.0']]);
  assert.match((await call('GET', '/demo/script')).text, /mount/);
  const b = pack({ version: '1.1.0' });
  const i = await call('POST', '/inspect', b);
  assert.equal(i.json.installed.version, '1.0.0');
  await call('POST', '', b, i.json.sha256);
  assert.equal((await call('GET', '')).json.items[0].version, '1.1.0');
  assert.equal((await call('DELETE', '/demo')).status, 204);
  assert.deepEqual((await call('GET', '')).json.items, []);
  assert.equal((await call('GET', '/demo/script')).status, 404);
});

test('without the server switch nothing is listed, loaded or installed', async (t) => {
  const { call } = await serve(t, false);
  assert.deepEqual((await call('GET', '')).json, { enabled: false, items: [] });
  for (const [m, u, b] of [['POST', '/inspect', pack()], ['POST', '', pack()], ['GET', '/demo/script'], ['DELETE', '/demo']]) assert.equal((await call(m, u, b)).status, 403, `${m} ${u}`);
});

test('bad files are refused and nothing is written', async (t) => {
  const { call, dir } = await serve(t);
  const bad = {
    text: strToU8('no zip'), noScript: zipSync({ 'addon.json': strToU8(JSON.stringify(manifest)) }), api: pack({ api: 2 }),
    path: pack({ id: '../x' }), wide: pack({ devices: [{ application: 'M-0064', text: 'x' }] }), version: pack({ version: 'x' }),
    big: zipSync({ 'addon.json': strToU8(JSON.stringify(manifest)), 'addon.js': new Uint8Array(21 * 1024 * 1024) }),
  };
  for (const [name, bytes] of Object.entries(bad)) assert.equal((await call('POST', '/inspect', bytes)).status, 422, name);
  assert.equal((await call('POST', '', pack(), '0'.repeat(64))).status, 409);
  assert.equal((await call('POST', '', new Uint8Array(6 * 1024 * 1024), 'x')).status, 413);
  assert.equal((await call('POST', '')).status, 400);
  assert.equal((await call('GET', '/..%2F..%2Fsettings/script')).status, 404);
  assert.equal(fs.existsSync(dir), false);
});

test('built-in extensions win, updates replace, scripts load only on demand', async () => {
  let items = [{ ...manifest, sha256: 'a' }, { ...manifest, id: 'fixed', sha256: 'b' }];
  let loads = 0;
  const api = { list: async () => ({ enabled: true, items }), script: async () => { loads++; return 'module.exports = { mount: () => 7 };'; } };
  const list = [{ id: 'fixed' }];
  const addons = createAddons(list);
  assert.deepEqual(await addons.refresh(api), []);
  assert.deepEqual(list.map((e) => e.id), ['fixed', 'demo']); assert.equal(list[0].addon, undefined); assert.equal(loads, 0);
  assert.equal((await list[1].load()).mount(), 7); await list[1].load(); assert.equal(loads, 1);
  const first = list[1];
  await addons.refresh(api); assert.equal(list[1], first);
  items = [{ ...manifest, sha256: 'c' }];
  assert.deepEqual(await addons.refresh(api), ['demo']); assert.notEqual(list[1], first);
  items = [];
  assert.deepEqual(await addons.refresh(api), ['demo']); assert.deepEqual(list.map((e) => e.id), ['fixed']);
  assert.throws(() => runAddonScript('module.exports = {};', 'x'), /mount/);
});
