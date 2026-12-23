import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createCompanion, companionGate, COMPANION_HEADER } from '../../src/editor/server/routes/companion.js';

function setup(opts = {}) {
  let holder = { win: 'browser', page: 'p1' };
  const sent = [];
  const projects = { editHolder: () => holder, guardEdit(prj, win) { if (holder && holder.win !== win) throw Object.assign(new Error('locked'), { status: 409 }); } };
  const c = createCompanion({ projects, keyOf: (w) => `key-${w}`, send: (type, data) => { sent.push({ type, ...data }); opts.onSend?.(c, data); }, answerMs: 80, turnMs: 60, idleMs: 60, ...opts });
  return { c, sent, hold: (h) => { holder = h; } };
}
const agree = { onSend: (c, d) => { if (d.kind === 'pause') setImmediate(() => c.answer(d.prj, 'browser', d.id, { ok: true })); } };
const code = (want) => (e) => e.extra?.code === want || assert.fail(`${e.extra?.code} statt ${want}: ${e.message}`);
const res = () => new EventEmitter();
const request = (path, method, headers) => ({ path, method, get: (n) => headers[n], t: (s) => s });

test('only the window that has the project can allow it, and only while it has it', async () => {
  const { c, hold } = setup(agree);
  await assert.rejects(c.begin('a', 'mcp', 'x'), code('companionOff'));
  assert.throws(() => c.allow('a', 'other', 'p9', true));
  c.allow('a', 'browser', 'p1', true);
  const { run } = await c.begin('a', 'mcp', 'x');
  assert.equal(c.windowFor('a', 'mcp', run, res()), 'browser');
  assert.equal(c.windowFor('a', 'someone', run, res()), null);
  assert.equal(c.windowFor('b', 'mcp', run, res()), null);
  hold({ win: 'browser', page: 'p2' });
  assert.equal(c.windowFor('a', 'mcp', run, res()), null);
  await assert.rejects(c.begin('a', 'mcp', 'x'), code('companionOff'));
});

test('no answer, a refusal and an answer from elsewhere change nothing', async () => {
  const silent = setup();
  silent.c.allow('a', 'browser', 'p1', true);
  await assert.rejects(silent.c.begin('a', 'mcp', 'x'), code('companionSilent'));
  assert.deepEqual(silent.c.answer('a', 'browser', silent.sent[0].id, { ok: true }), { go: false });
  const no = setup({ onSend: (c, d) => { if (d.kind === 'pause') setImmediate(() => { assert.deepEqual(c.answer(d.prj, 'other', d.id, { ok: true }), { go: false }); c.answer(d.prj, 'browser', d.id, { ok: false, reason: 'dialog' }); }); } });
  no.c.allow('a', 'browser', 'p1', true);
  await assert.rejects(no.c.begin('a', 'mcp', 'x'), code('companionRefused'));
});

test('one at a time, ends on time-out but not while a request is running', async () => {
  const { c, sent } = setup(agree);
  c.allow('a', 'browser', 'p1', true);
  const { run } = await c.begin('a', 'mcp', 'x');
  const open = res();
  c.windowFor('a', 'mcp', run, open);
  await assert.rejects(c.begin('a', 'mcp2', 'y'), code('companionBusy'));
  await new Promise((r) => { setTimeout(r, 100); });
  assert.equal(c.running('a', run), true);
  open.emit('finish');
  await new Promise((r) => { setTimeout(r, 100); });
  assert.equal(c.running('a', run), false);
  assert.equal(sent.at(-1).kind, 'end');
  assert.deepEqual(c.end('a', 'mcp', run), { ended: false });
});

test('the gate passes changes on, but never locks, passwords, restoring or deleting', async () => {
  const { c } = setup(agree);
  c.allow('a', 'browser', 'p1', true);
  const { run } = await c.begin('a', 'mcp', 'x');
  const gate = companionGate(c);
  const go = (path, method = 'POST') => { const q = request(path, method, { [COMPANION_HEADER]: run, 'X-OpenKNX-Window': 'mcp' }); let next = false; gate(q, res(), () => { next = true; }); assert.equal(next, true); return q; };
  assert.equal(go('/projects/a/links/batch').companionWin, 'browser');
  for (const p of ['edit-session', 'edit-session/release', 'close', 'lock', 'password', 'snapshots/backup/x/restore/jobs']) assert.equal(go(`/projects/a/${p}`).companionWin, undefined, p);
  assert.equal(go('/projects/a', 'DELETE').companionWin, undefined);
  assert.equal(go('/projects/a', 'PATCH').companionWin, 'browser');
  assert.equal(go('/diagnostics/device/program/queue').companionFor('a'), 'browser');
  assert.equal(go('/diagnostics/device/program/queue').companionFor('b'), null);
});

test('the activity list is limited and only holds plain text fields', () => {
  const { c } = setup();
  for (let i = 0; i < 510; i++) c.log('a', { tool: 't', text: `n${i}\n${'x'.repeat(999)}`, state: 'strange', ms: -5, more: 1 });
  const rows = c.activity('a', 1000);
  assert.equal(rows.length, 500);
  assert.equal(rows[0].text.length, 300);
  assert.deepEqual(Object.keys(rows[0]), ['id', 'at', 'tool', 'text', 'state', 'ms', 'client']);
  assert.deepEqual([rows[0].state, rows[0].ms], ['ok', 0]);
});
