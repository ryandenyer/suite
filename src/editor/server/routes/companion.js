import crypto from 'node:crypto';
import { handle, windowOf, pageOf } from './kit.js';
import { StoreError } from '../store/projects.js';
import { windowIdOf } from '../store/projects/edit-lock.js';

export const COMPANION_HEADER = 'X-OpenKNX-Companion';
export const LOG_MAX = 500;
const OWN_ONLY = /^\/(edit-session|close|lock|unlock|password|prepare|snapshots|upgrade)/i;
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function createCompanion({ projects, keyOf, send, answerMs = 12000, turnMs = 15000, idleMs = 30000 }) {
  const rooms = new Map();
  const runs = new Map();
  const asks = new Map();
  const logs = new Map();
  const newId = () => crypto.randomBytes(12).toString('base64url');
  const off = () => new StoreError(409, 'Das Projekt ist in einem Fenster geöffnet, das Mitbearbeiten ist dort nicht eingeschaltet.', { code: 'companionOff' });

  function room(prj) {
    const h = projects.editHolder(prj);
    const r = rooms.get(prj);
    if (r && (!h || h.win !== r.win || (h.page && r.page && h.page !== r.page))) { rooms.delete(prj); return null; }
    return r ?? null;
  }
  const runOf = (prj) => { const s = runs.get(prj); if (s && room(prj)?.win !== s.win) { stop(s, { lost: true }); return null; } return s ?? null; };
  const tell = (prj, win, kind, data = {}) => send('companion', { prj, to: keyOf(win), kind, ...data });

  function ask(prj, kind, data = {}) {
    const r = room(prj);
    if (!r) throw off();
    const id = newId();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { asks.delete(id); reject(new StoreError(409, 'Das Fenster mit dem Projekt antwortet nicht.', { code: 'companionSilent' })); }, answerMs);
      asks.set(id, { prj, win: r.win, done: (v) => { clearTimeout(timer); asks.delete(id); resolve(v); } });
      tell(prj, r.win, kind, { id, ...data });
    });
  }
  function answer(prj, win, id, body) {
    const a = asks.get(id);
    if (!a || a.prj !== prj || a.win !== win) return { go: false };
    a.done(body);
    return { go: true };
  }

  function arm(s) {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { if (s.busy > 0) arm(s); else stop(s, { expired: true }); }, idleMs);
    s.timer.unref?.();
  }
  function stop(s, data = {}) {
    if (runs.get(s.prj) !== s) return;
    runs.delete(s.prj);
    clearTimeout(s.timer);
    tell(s.prj, s.win, 'end', { run: s.id, ...data });
  }

  const turns = new Map();
  async function begin(prj, by, label) {
    const end = Date.now() + turnMs;
    while (runOf(prj) || turns.has(prj)) {
      if (Date.now() > end) throw new StoreError(409, 'Eine andere Änderung läuft noch.', { code: 'companionBusy' });
      await new Promise((r) => { setTimeout(r, 50); });
    }
    if (!room(prj)) throw off();
    turns.set(prj, by);
    try {
      const run = newId();
      const r = await ask(prj, 'pause', { run, label });
      if (r?.ok !== true) throw new StoreError(409, 'Das Fenster mit dem Projekt lässt gerade keine Änderung zu.', { code: 'companionRefused', reason: text(r?.reason, 40) });
      const h = room(prj);
      if (!h) throw off();
      const s = { id: run, prj, by, win: h.win, busy: 0, timer: null };
      runs.set(prj, s);
      arm(s);
      return { run };
    } finally { turns.delete(prj); }
  }

  return {
    room, ask, answer, begin,
    allow(prj, win, page, on) {
      projects.guardEdit(prj, win);
      const h = projects.editHolder(prj);
      if (!h || h.win !== win) throw new StoreError(409, 'Das Projekt ist hier nicht zum Bearbeiten geöffnet.', { code: 'notHolder' });
      if (on) rooms.set(prj, { win, page });
      else { const s = runs.get(prj); rooms.delete(prj); if (s) stop(s); }
      return { on, key: keyOf(win) };
    },
    end(prj, by, id, data) {
      const s = runs.get(prj);
      if (!s || s.id !== id || s.by !== by) return { ended: false };
      stop(s, data);
      return { ended: true };
    },
    running: (prj, id) => runOf(prj)?.id === id,
    windowFor(prj, by, id, res) {
      const s = runOf(prj);
      if (!s || s.id !== id || s.by !== by) return null;
      s.busy++;
      arm(s);
      let open = true;
      const done = () => { if (open) { open = false; s.busy--; if (runs.get(prj) === s) arm(s); } };
      res.on('finish', done);
      res.on('close', done);
      return s.win;
    },
    log(prj, entry) {
      const rows = logs.get(prj) ?? [];
      const e = { id: newId(), at: Date.now(), tool: text(entry?.tool, 60), text: text(entry?.text, 300), state: ['ok', 'failed'].includes(entry?.state) ? entry.state : 'ok', ms: Math.max(0, Math.round(Number(entry?.ms) || 0)), client: text(entry?.client, 60) };
      rows.unshift(e);
      rows.length = Math.min(rows.length, LOG_MAX);
      logs.set(prj, rows);
      const r = room(prj);
      if (r) tell(prj, r.win, 'log', { entry: e });
      return e;
    },
    activity: (prj, limit) => (logs.get(prj) ?? []).slice(0, limit),
    drop(prj) { const s = runs.get(prj); if (s) stop(s); rooms.delete(prj); logs.delete(prj); },
  };
}

export function companionGate(companion) {
  return (req, res, next) => {
    const id = windowIdOf(req.get(COMPANION_HEADER));
    if (!id) return next();
    const m = /^\/projects\/([^/]+)(\/.*)?$/.exec(req.path);
    if (m && OWN_ONLY.test(m[2] ?? '')) return next();
    if (m && req.method === 'DELETE' && !/[^/]/.test(m[2] ?? '')) return next();
    const prj = m ? decodeURIComponent(m[1]) : null;
    if (!prj) { req.companionFor = (p) => companion.windowFor(p, windowIdOf(req.get('X-OpenKNX-Window')), id, res); return next(); }
    const win = companion.windowFor(prj, windowIdOf(req.get('X-OpenKNX-Window')), id, res);
    if (!win) return res.status(409).json({ error: req.t('Die Mitbearbeitung wurde beendet.'), code: 'companionEnded' });
    req.companionWin = win;
    next();
  };
}

export function companionRoutes({ app, json, P, projects, companion }) {
  const by = (req) => windowIdOf(req.get('X-OpenKNX-Window'));
  const at = `${P}/:prj/companion`;
  const fresh = (res) => res.set('Cache-Control', 'no-store');
  app.get(at, handle((req, res) => {
    const h = projects.editHolder(req.params.prj);
    const run = typeof req.query.run === 'string' ? companion.running(req.params.prj, req.query.run) : undefined;
    fresh(res).json({ on: !!companion.room(req.params.prj), open: !!h, mine: !!h && h.win === by(req), ...(run !== undefined && { running: run }) });
  }));
  app.put(at, json, handle((req, res) => { res.json(companion.allow(req.params.prj, windowOf(req), pageOf(req), req.body?.on === true)); }));
  app.get(`${at}/activity`, handle((req, res) => {
    fresh(res).json({ items: companion.activity(req.params.prj, Math.min(LOG_MAX, Math.max(1, Number(req.query.limit) || 50))) });
  }));
  app.post(`${at}/activity`, json, handle((req, res) => { res.json(companion.log(req.params.prj, req.body)); }));
  app.post(`${at}/begin`, json, handle(async (req, res) => {
    if (!by(req)) throw new StoreError(400, 'Die Fensterkennung fehlt.', { code: 'windowRequired' });
    res.json(await companion.begin(req.params.prj, by(req), text(req.body?.label, 120)));
  }));
  app.post(`${at}/end`, json, handle((req, res) => { res.json(companion.end(req.params.prj, by(req), req.body?.run)); }));
  app.post(`${at}/selection`, json, handle(async (req, res) => { res.json(await companion.ask(req.params.prj, 'selection')); }));
  app.post(`${at}/navigate`, json, handle(async (req, res) => {
    const target = req.body?.target;
    if (!target || typeof target !== 'object' || JSON.stringify(target).length > 4000) throw new StoreError(400, 'Das Ziel fehlt.', { code: 'targetRequired' });
    res.json(await companion.ask(req.params.prj, 'navigate', { target }));
  }));
  app.post(`${at}/answer`, json, handle((req, res) => { res.json(companion.answer(req.params.prj, windowOf(req), req.body?.id, req.body?.data ?? null)); }));
}
