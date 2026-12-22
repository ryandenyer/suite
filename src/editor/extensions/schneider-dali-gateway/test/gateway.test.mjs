import test from 'node:test';
import assert from 'node:assert/strict';
import { createGateway } from '../core/gateway.js';
import { planCommission } from '../core/plan.js';
import { encodeCommission, typeText } from '../core/protocol.js';
import { slotOfRef, readSlots } from '../core/slots.js';
import { fakeGateway } from './fake-gateway.js';

const make = (opts) => { const f = fakeGateway(opts); let t = 0; return { f, gw: createGateway(f.bus, { sleep: async (ms) => { t += ms; }, now: () => t }) }; };
const groupOf = (s) => ({ 0: 0, 1: 1, 2: 1, 3: 32, 4: 16 })[s] ?? 32;

test('snapshot decodes devices, limits and failures without writing', async () => {
  const { f, gw } = make();
  const s = await gw.snapshot();
  assert.deepEqual(s.ecgs.filter((e) => e.present).map((e) => [e.index, e.slot, e.group]), [[0, 1, 1], [1, 0, 0]]);
  assert.equal(s.ecgs[0].longAddress, '123400');
  assert.deepEqual([s.ecgs[0].minKelvin, s.ecgs[0].maxKelvin], [2710, 6535]);
  assert.equal(s.ecgs[0].ecgError, true); assert.equal(s.ecgs[1].ecgError, false);
  assert.equal(typeText(s.ecgs[0]), 'DT8 TC');
  assert.equal(f.log.length, 0);
});
test('no change writes back exactly what was read', async () => {
  const { gw } = make();
  const { ecgs } = await gw.snapshot();
  const b = encodeCommission(planCommission(ecgs, new Map(), groupOf));
  assert.deepEqual([...b.slice(0, 6)], [1, 1, 0, 0, 255, 255]);
});
test('find new, then assign only the new device', async () => {
  const { f, gw } = make();
  await gw.findNew();
  assert.deepEqual(f.log[0], [218, 2, 1, 0]);
  const { ecgs } = await gw.snapshot();
  assert.equal(ecgs[2].assigned, false);
  await gw.commission(ecgs, planCommission(ecgs, new Map([[2, 2]]), groupOf));
  assert.deepEqual((await gw.snapshot()).ecgs.filter((e) => e.present).map((e) => [e.index, e.slot, e.group]), [[0, 1, 1], [1, 0, 0], [2, 2, 1]]);
  assert.deepEqual(f.log.slice(1), [[224], [218, 24, 0, 0]]);
});
test('swap and unassign', async () => {
  const { gw } = make();
  const { ecgs } = await gw.snapshot();
  await gw.commission(ecgs, planCommission(ecgs, new Map([[0, 0], [1, 1]]), groupOf));
  const now = (await gw.snapshot()).ecgs;
  assert.deepEqual([now[0].slot, now[1].slot], [0, 1]);
  await gw.commission(now, planCommission(now, new Map([[0, null]]), groupOf));
  assert.equal((await gw.snapshot()).ecgs[0].assigned, false);
});
test('invalid plans are refused', async () => {
  const { ecgs } = await make().gw.snapshot();
  assert.throws(() => planCommission(ecgs, new Map([[0, 0]]), groupOf), { code: 'duplicate' });
  assert.throws(() => planCommission(ecgs, new Map([[0, 3]]), groupOf), { code: 'noGroup' });
  assert.throws(() => planCommission(ecgs, new Map([[9, 4]]), groupOf), { code: 'missing' });
});
test('stale data stops before any write', async () => {
  const { f, gw } = make();
  const { ecgs } = await gw.snapshot();
  f.add(5, 32, 255);
  await assert.rejects(gw.commission(ecgs, ecgs), { code: 'changed' });
  assert.equal(f.log.length, 0);
});
test('timeout, failed verification and refused writes are reported', async () => {
  const a = make({ stuck: true });
  await assert.rejects(a.gw.findNew(), { code: 'timeout' });
  const b = make({ ignoreSync: true });
  const { ecgs } = await b.gw.snapshot();
  await assert.rejects(b.gw.commission(ecgs, planCommission(ecgs, new Map([[0, 4]]), groupOf)), { code: 'verify' });
  const c = make(); c.f.bus.propWrite = async () => { throw Object.assign(new Error('refused'), { code: 'propRefused' }); };
  await assert.rejects(c.gw.blinkEcg(0, true), { code: 'propRefused' });
});
test('module instances map to ECG numbers', () => {
  assert.equal(slotOfRef('M-0064_A-7312-40-C823-O00EF_MD-4_M-3_P-2_R-2'), 0);
  assert.equal(slotOfRef('M-0064_A-7312-40-C823-O00EF_MD-4_M-3_MI-64_P-2_R-2'), 63);
  assert.equal(slotOfRef('X_MI-65_P-2'), null);
  assert.equal(readSlots([{ ref: 'X_MI-2_P-2', value: '1' }], [])[1].group, 1);
});
