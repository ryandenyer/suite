import { t } from './i18n.js';
import { viewStorage } from '../platform/view-storage.js';
import { openDialogCount } from './dialog-frame.js';

const KEY = 'openknx.companion';
const CHECK_MS = 1500;
const RUN_CHECK_MS = 3000;
const LOST_MS = 60000;
const NAV_MS = 2500;
const ROWS = 100;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

const el = (tag, cls, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const [k, v] of Object.entries(attrs)) if (k === 'text') n.textContent = v; else n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
const icon = (name) => el('span', `mdi mdi-${name}`, { 'aria-hidden': 'true' });

export function createCompanionUi(ctx, { host }) {
  const api = ctx.config.api.projects.companion;
  const declared = new Map();
  const logs = new Map();
  let run = null;
  let panel = null;

  const wanted = () => { try { const v = JSON.parse(viewStorage().getItem(KEY) ?? '[]'); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); } };
  const remember = (prj, on) => {
    const s = wanted();
    if (on) s.add(prj); else s.delete(prj);
    try { viewStorage().setItem(KEY, JSON.stringify([...s])); } catch { }
  };
  const holds = (prj) => !!ctx.projectHeld?.(prj);
  const isOn = (prj) => declared.has(prj);
  const shown = () => { const p = ctx.shownProjectId?.() ?? null; return p && holds(p) ? p : null; };
  const errorText = (e) => String(e?.message ?? e);

  async function set(prj, on) {
    const r = await api.set(prj, on);
    if (on) declared.set(prj, r.key); else declared.delete(prj);
    draw();
  }
  let checking = false;
  async function check() {
    if (checking) return;
    checking = true;
    try {
      for (const prj of [...declared.keys()]) if (!holds(prj)) declared.delete(prj);
      for (const prj of wanted()) if (holds(prj) && !declared.has(prj)) { try { await set(prj, true); } catch { } }
    } finally { checking = false; }
    draw();
  }

  const button = el('button', 'tool-btn is-icons', { type: 'button', 'aria-haspopup': 'dialog' }, icon('robot-outline'));
  host.append(button);
  button.addEventListener('click', () => (panel ? close() : open()));

  function draw() {
    const prj = shown();
    host.hidden = !prj;
    if (!prj) { close(); return; }
    const on = isOn(prj);
    button.classList.toggle('is-pressed', on);
    button.title = on ? t('KI-Assistent (MCP): darf mitbearbeiten') : t('KI-Assistent (MCP): Mitbearbeiten ist aus');
    button.setAttribute('aria-expanded', String(!!panel));
    if (panel) fill(prj);
  }

  function open() {
    const prj = shown();
    if (!prj) return;
    const box = el('input', '', { type: 'checkbox' });
    const list = el('div', 'companion-list', { role: 'list', tabindex: '0' });
    const hint = el('p', 'companion-hint');
    panel = {
      box, list, hint, prj: null, ac: new AbortController(),
      element: el('section', 'companion-panel', { role: 'dialog', 'aria-label': t('KI-Assistent') },
        el('header', 'companion-head', {}, icon('robot-outline'), el('span', '', { text: t('KI-Assistent') })),
        el('label', 'companion-switch', {}, box, el('span', '', { text: t('Mitbearbeiten in diesem Projekt erlauben') })),
        hint, el('div', 'companion-sub', { text: t('Aktivität') }), list),
    };
    const { signal } = panel.ac;
    box.addEventListener('change', async () => {
      const p = panel?.prj;
      const on = box.checked;
      if (!p) return;
      box.disabled = true;
      try { await set(p, on); remember(p, on); } catch (e) { ctx.setStatus(errorText(e), e); }
      box.disabled = false;
      draw();
    });
    document.body.append(panel.element);
    const r = button.getBoundingClientRect();
    panel.element.style.top = `${Math.round(r.bottom + 4)}px`;
    panel.element.style.right = `${Math.max(4, Math.round(innerWidth - r.right))}px`;
    document.addEventListener('pointerdown', (e) => { if (!panel?.element.contains(e.target) && !button.contains(e.target)) close(); }, { signal, capture: true });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); button.focus(); } }, { signal, capture: true });
    draw();
    box.focus();
  }
  function close() {
    if (!panel) return;
    panel.ac.abort();
    panel.element.remove();
    panel = null;
    button.setAttribute('aria-expanded', 'false');
  }
  function fill(prj) {
    const on = isOn(prj);
    if (panel.prj !== prj) {
      panel.prj = prj;
      api.activity(prj, ROWS).then((r) => { logs.set(prj, r.items); if (panel?.prj === prj) rows(prj); }, () => {});
      rows(prj);
    }
    if (!panel.box.disabled) panel.box.checked = on;
    panel.hint.textContent = on
      ? t('Der Assistent ändert das Projekt neben diesem Fenster. Offene Eingaben werden vorher gespeichert, die Ansicht aktualisiert sich selbst, und Rückgängig nimmt auch seine Schritte zurück.')
      : t('Der Assistent kann das Projekt lesen, aber nicht ändern, solange es hier geöffnet ist.');
  }
  function rows(prj) {
    const items = logs.get(prj) ?? [];
    panel.list.replaceChildren(...(items.length ? items.map((x) => {
      const time = new Date(x.at).toLocaleTimeString();
      return el('div', `companion-row${x.state === 'failed' ? ' is-failed' : ''}`, { role: 'listitem', title: [x.client, `${x.ms} ms`].filter(Boolean).join(' · ') },
        icon(x.state === 'failed' ? 'alert-circle-outline' : 'check'), el('span', 'companion-tool', { text: x.tool }), el('span', 'companion-text', { text: x.text }), el('time', '', { text: time }));
    }) : [el('p', 'companion-hint', { text: t('Noch keine Aufrufe.') })]));
  }

  const veiled = ['.shell-body', '.shell-toolbar', '.shell-title'];
  const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const KEYS = ['keydown', 'keypress', 'keyup', 'paste', 'drop'];
  function veil(on) {
    for (const k of KEYS) (on ? addEventListener : removeEventListener)(k, swallow, true);
    for (const s of veiled) { const n = document.querySelector(s); if (n) n.inert = on; }
    document.body.classList.toggle('companion-busy', on);
  }
  const focusOf = () => { const a = document.activeElement; return a && a !== document.body ? { a, id: a.id } : null; };
  const refocus = (f) => { const n = f && (f.a.isConnected ? f.a : f.id && document.getElementById(f.id)); try { n?.focus?.({ preventScroll: true }); } catch { } };

  const changes = (prj) => ({ changed: { project: true, devices: (ctx.projectModel?.(prj)?.devices ?? []).map((d) => ({ id: d.id })) } });
  const refresh = (prj) => ctx.projectUndo.outside(prj, async (ready) => (ready ? changes(prj) : null)).catch((e) => ctx.setStatus(errorText(e), e));

  async function pause(prj, data) {
    const say = (body) => api.answer(prj, data.id, body).then((r) => r?.go === true, () => false);
    if (openDialogCount() > 0) { await say({ ok: false, reason: 'dialog' }); return; }
    const focus = focusOf();
    try {
      const changed = await ctx.projectUndo.outside(prj, async (ready, reason) => {
        if (!ready) { await say({ ok: false, reason }); return null; }
        let finish;
        const over = new Promise((r) => { finish = r; });
        run = { prj, id: data.run, finish };
        veil(true);
        if (!(await say({ ok: true }))) return null;
        watchRun(run);
        await over;
        return changes(prj);
      });
      if (changed) ctx.setStatus(t('Der Assistent hat das Projekt geändert: {label}', { label: data.label }), 'note');
    } catch (e) { ctx.setStatus(errorText(e), e); } finally {
      run = null;
      veil(false);
      refocus(focus);
    }
  }
  async function watchRun(r) {
    let good = Date.now();
    while (run === r) {
      await wait(RUN_CHECK_MS);
      if (run !== r) return;
      try { if ((await api.status(r.prj, r.id)).running === false) { r.finish(); return; } good = Date.now(); } catch { if (Date.now() - good > LOST_MS) { r.finish(); return; } }
    }
  }

  function selection(prj) {
    const d = ctx.projectData?.(prj);
    const x = d?.focus === 'lower' && d.lowerOpen ? d.lower : d;
    const st = ctx.tabs.find((tb) => tb.state?.prj === prj && tb.state.dev === x?.sel?.dev)?.state ?? null;
    const ids = Array.isArray(st?.comSel) && st.comSel.length ? st.comSel : st?.highlightCo ? [String(st.highlightCo).split('@')[0]] : [];
    return { shown: ctx.shownProjectId?.() === prj, view: x?.panel ?? null, selection: x?.sel ?? null, table_selection: x?.tableSel ?? null, tab: st?.tab ?? null, objects: st?.tab === 'coms' ? ids.slice(0, 50) : [], hidden: document.visibilityState === 'hidden' };
  }
  async function navigate(prj, target) {
    if (ctx.shownProjectId?.() !== prj) return { ok: false, reason: 'notShown' };
    if (openDialogCount() > 0) return { ok: false, reason: 'dialog' };
    const go = Promise.resolve(ctx.jumpToStep(prj, target.jump ?? null, { object: target.object ?? null }, { dir: 'redo', out: {} })).then((v) => ({ ok: v !== false }), (e) => ({ ok: false, reason: errorText(e) }));
    return Promise.race([go, wait(NAV_MS).then(() => ({ ok: true, unconfirmed: true }))]);
  }

  function onEvent(data) {
    const prj = data?.prj;
    if (typeof prj !== 'string' || !declared.has(prj) || declared.get(prj) !== data.to) return;
    if (data.kind === 'pause') pause(prj, data);
    else if (data.kind === 'end') { if (run?.id === data.run) run.finish(); else refresh(prj); }
    else if (data.kind === 'selection') api.answer(prj, data.id, selection(prj)).catch(() => {});
    else if (data.kind === 'navigate') navigate(prj, data.target).then((r) => api.answer(prj, data.id, r)).catch(() => {});
    else if (data.kind === 'log') {
      const items = logs.get(prj) ?? [];
      logs.set(prj, [data.entry, ...items].slice(0, ROWS));
      if (panel?.prj === prj) rows(prj);
    }
  }

  setInterval(check, CHECK_MS);
  check();
  return { onEvent, active: () => declared.size > 0, reset() { declared.clear(); check(); } };
}
