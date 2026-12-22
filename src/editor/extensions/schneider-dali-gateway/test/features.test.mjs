import test from 'node:test';
import assert from 'node:assert/strict';
import { createGateway } from '../core/gateway.js';
import { decodeColor, encodeColor, groupColor } from '../core/color.js';
import { decodeTemplates, encodeTemplates } from '../core/templates.js';
import { encodeScenes } from '../core/scenes.js';
import { makeBackup, parseBackup } from '../core/backup.js';
import { fakeGateway } from './fake-gateway.js';
const make = (o) => { const f = fakeGateway(o); let t = 0; return { f, gw: createGateway(f.bus, { sleep: async (ms) => { t += ms; }, now: () => t }) }; };

test('colours round-trip', () => {
  for (const [c, v] of [[4, { kelvin: 3000 }], [5, { x: 0.313, y: 0.329 }], [6, { r: 1, g: 2, b: 3, w: 4 }], [7, { r: 9, g: 8, b: 7 }], [8, { h: 240, s: 50, v: 100 }], [9, { h: 120, s: 20, v: 40, w: 5 }]]) assert.deepEqual(decodeColor(c, encodeColor(c, v)), v);
  assert.deepEqual(encodeColor(4, { kelvin: 3000 }), [0xb8, 0x0b, 0, 0]);
  assert.deepEqual([groupColor(1), groupColor(2, 0), groupColor(2, 2), groupColor(3, 0, 2), groupColor(0)], [4, 7, 8, 9, null]);
});
test('scenes: empty list, write, read back, more than one block', async () => {
  const { f, gw } = make();
  const s = await gw.readScenes();
  assert.equal(s.flatMap((x) => x.items).length, 0);
  s[2].knx = 40; s[2].fade = 9; s[3].knx = 3;
  for (let i = 0; i < 40; i++) s[i % 2].items.push({ target: i, value: 128, color: [0xb8, 0x0b, 0, 0], keepColor: i === 3, keepValue: i === 4 });
  await gw.writeScenes(s);
  assert.deepEqual(await gw.readScenes(), s);
  assert.deepEqual(f.log.at(-1), [218, 25, 0, 0]);
  s[0].knx = 40;
  assert.throws(() => encodeScenes(s), { code: 'scenes' });
});
test('templates: every minute survives, write and read back', async () => {
  const t = decodeTemplates(new Uint8Array(0), new Uint8Array(160));
  for (let m = 0; m < 60; m++) t[1].events.push({ func: 1, value: [255, 0, 0, 0], fade: 5, days: 127, hour: 23, minute: m });
  t[1].mode = 2; t[1].overwritable = true; t[1].members = [0, 15, 16, 79];
  const e = encodeTemplates(t);
  assert.deepEqual(decodeTemplates(e.events, e.members), t);
  const { f, gw } = make();
  assert.equal((await gw.readTemplates()).flatMap((x) => x.events).length, 0);
  await gw.writeTemplates(t);
  assert.deepEqual(await gw.readTemplates(), t);
  assert.deepEqual(f.log.at(-1), [218, 27, 0, 0]);
});
test('commands use the DCA byte layout', async () => {
  const { f, gw } = make();
  await gw.findNew({ keepMissing: false, deleteForeign: true, group: 3 }); await gw.newInstallation({ group: 2 });
  await gw.blinkGroup(4, true); await gw.blinkGroup(4, false); await gw.blinkAll(true); await gw.blinkAll(false); await gw.switchAll(true);
  await gw.deleteEcg(1); await gw.inhibitConverters(); await gw.testScene(5); await gw.setColor(1, 4, [0xb8, 0x0b, 0, 0]); await gw.setColor(18, 7, [1, 2, 3, 0]);
  assert.deepEqual(f.log, [[218, 2, 2, 3], [218, 1, 0, 2], [218, 4, 4, 0], [218, 4, 132, 0], [218, 4, 255, 0], [218, 4, 128, 0], [218, 10, 255, 0], [218, 28, 1, 0], [218, 29, 0, 0], [218, 7, 5, 0], [227, 4, 0xb8, 0x0b, 0, 0, 2, 1, 0], [227, 7, 1, 2, 3, 0, 1, 2, 0]]);
});
test('easy replace explains why it failed', async () => {
  await make().gw.easyReplace();
  await assert.rejects(make({ replaceError: 9 }).gw.easyReplace(), /No new ECG/);
});
test('template test writes only its own member row', async () => {
  const { f, gw } = make(); f.mem[226].fill(7);
  await gw.testTemplate({ index: 2, members: [1], mode: 1, events: [] }, { func: 4, value: [0xb8, 0x0b, 0, 0] });
  assert.deepEqual([...f.mem[226].slice(19, 31)], [7, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7]);
  assert.deepEqual(f.log.at(-1), [227, 4, 0xb8, 0x0b, 0, 0, 0, 2, 0]);
});
test('backup restores everything to an empty gateway', async () => {
  const a = make(); const s = await a.gw.readScenes(); s[0].items.push({ target: 1, value: 9, color: [0, 0, 0, 0], keepColor: false, keepValue: false }); await a.gw.writeScenes(s);
  const text = makeBackup(await a.gw.readAll(), { application: 'A', device: '1.1.2' });
  const b = make(); b.f.mem[203].fill(255);
  await b.gw.restore(parseBackup(text, 'A').raw);
  assert.deepEqual(await b.gw.readAll(), await a.gw.readAll());
  assert.deepEqual(b.f.log.at(-1), [218, 26, 0, 0]);
  assert.throws(() => parseBackup(text, 'B'), { code: 'backup' });
  assert.throws(() => parseBackup(text.replace(/"ecg": "../, '"ecg": "'), 'A'), { code: 'backup' });
  assert.throws(() => parseBackup('{}', 'A'), { code: 'backup' });
});
test('scenes and templates: stale data stops before any write, a wrong read-back is reported', async () => {
  for (const [read, write, pid, edit] of [
    ['readScenes', 'writeScenes', 212, (s) => { s[0].fade = 9; }],
    ['readTemplates', 'writeTemplates', 226, (t) => { t[0].members = [1]; }],
  ]) {
    const { f, gw } = make(); const before = await gw[read](); const next = structuredClone(before); edit(next);
    f.mem[pid][5] = 15;
    await assert.rejects(gw[write](next, { before }), { code: 'changed' });
    assert.equal(f.log.length, 0);
    f.mem[pid][5] = 0;
    const w = f.bus.propWrite; f.bus.propWrite = async (o) => { await w(o); if (o.pid === pid) f.mem[pid][7] = 15; };
    await assert.rejects(gw[write](next, { before }), { code: 'verify' });
  }
});
test('a gateway without KNX scene table: reading works, writing changes nothing', async () => {
  const { f, gw } = make(); const { propRead, propWrite } = f.bus; const refuse = () => { throw Object.assign(new Error('no'), { data: { code: 'propRefused' } }); };
  f.bus.propRead = async (o) => (o.pid === 228 ? refuse() : propRead(o)); f.bus.propWrite = async (o) => (o.pid === 228 ? refuse() : propWrite(o));
  const s = await gw.readScenes(); assert.equal(s[4].knx, 5);
  await assert.rejects(gw.writeScenes(s)); assert.equal(f.log.length, 0);
});
