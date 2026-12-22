import { el } from './dom.js';
import { t } from './i18n.js';
import { createColumnTable, PIN_W } from './column-table.js';
import { createContextMenu } from './context-menu.js';
import { createTableSelection } from './table-select.js';
import { createToolbarFit } from './toolbar-fit.js';
import { ask, messageBox } from './dialog.js';
import { ADDON_SUFFIX } from '../core/addon-manifest.js';

export function renderExtensionsSection(ctx, { sectionHead, saveSettings, loadSettings }) {
  const root = el('section', 'settings-section settings-extensions', { 'data-section': 'extensions' });
  const box = el('div', 'settings-master-table');
  const state = { list: null, makers: new Map(), addons: null, busy: false };
  const ctxMenu = createContextMenu();
  let tbl = null;
  let sel = null;
  let onBtn = null;
  let offBtn = null;
  let addBtn = null;
  let removeBtn = null;
  let barFit = null;
  let destroyed = false;

  const disabled = () => new Set(Array.isArray(loadSettings().extensionsDisabled) ? loadSettings().extensionsDisabled : []);
  const makerHex = (maker) => String(maker).replace(/^M-/i, '').toUpperCase();
  const makerName = (ext) => ext.makerName ?? state.makers.get(makerHex(ext.maker)) ?? ext.maker;
  const deviceGroups = (ext) => {
    const by = new Map();
    for (const d of ext.devices) {
      const k = t(d.text);
      if (!by.has(k)) by.set(k, new Set());
      by.get(k).add(d.application);
    }
    return [...by].map(([text, apps]) => ({ text, apps: [...apps] }));
  };
  const devicesText = (ext) => deviceGroups(ext).map((g) => `${g.text} (${g.apps.join(', ')})`).join(', ');
  const devicesTip = (ext) => deviceGroups(ext).flatMap((g) => g.apps.map((a) => `${a}: ${g.text}`)).join('\n');
  const devicesSort = (ext) => deviceGroups(ext).map((g) => g.text).join(', ');

  function setActive(ids, active) {
    const off = disabled();
    for (const id of ids) { if (active) off.delete(id); else off.add(id); }
    saveSettings({ extensionsDisabled: off.size ? [...off] : null }, (ok, failText) => {
      const redraw = () => { tbl?.update(config()); sel?.sync(); syncActions(); };
      if (!ok) { ctx.setStatus?.(failText, true); redraw(); return; }
      redraw();
      ctx.memo?.extensions?.host?.applyDisabled();
    });
  }
  const selectedIds = () => (sel?.ids() ?? []).filter((id) => byId(id));
  const syncActions = () => {
    const ids = selectedIds();
    const off = disabled();
    if (onBtn) onBtn.disabled = !ids.some((id) => off.has(id));
    if (offBtn) offBtn.disabled = !ids.some((id) => !off.has(id));
    if (addBtn) { addBtn.hidden = !state.addons?.state.enabled; addBtn.disabled = state.busy; }
    if (removeBtn) { removeBtn.hidden = !state.addons?.state.enabled; removeBtn.disabled = state.busy || !ids.some((id) => byId(id)?.addon); }
    if (addonHint) addonHint.hidden = !state.addons || state.addons.state.enabled;
    barFit?.update?.();
  };
  const button = (action, icon, label, onClick) => {
    const b = el('button', 'tool-btn', { type: 'button', 'data-action': action }, el('span', `mdi mdi-${icon}`), el('span', 'tool-btn-text', { text: label }));
    b.addEventListener('click', onClick);
    return b;
  };
  const byId = (id) => (state.list ?? []).find((e) => e.id === id);

  const config = () => ({
    simple: true, cls: 'data-table project-devices-table settings-extension-cols', fit: true, lead: true,
    columns: [
      { key: 'on', title: t('Status'), headIcon: 'check-circle-outline', fixedWidth: true, width: PIN_W },
      { key: 'name', title: t('Name'), sample: 'MDT Bedienzentrale-Symbole', shrink: 'end', grow: 0, minWidth: 80 },
      { key: 'version', title: t('Add-on'), sample: '10.10.10' },
      { key: 'maker', title: t('Hersteller'), sample: 'Beispiel GmbH' },
      { key: 'addin', title: t('Addin-Id'), sample: 'M0083-A0041' },
      { key: 'devices', title: t('Geräte'), grow: 1, minWidth: 60, shrink: 'end', tipOnly: true },
    ],
    items: state.list ?? [], emptyText: state.list ? t('Keine Erweiterungen vorhanden.') : t('Erweiterungen werden gelesen …'),
    onChange: () => { tbl?.update(config()); sel?.sync(); }, defaultSort: { key: 'name', dir: 1 },
    value: (e, k) => ({ on: disabled().has(e.id) ? 1 : 0, name: t(e.name).toLowerCase(), version: e.addon?.version ?? '', maker: makerName(e).toLowerCase(), devices: devicesSort(e).toLowerCase(), addin: e.addinId ?? '' })[k],
    row: (e) => {
      const isOn = !disabled().has(e.id);
      return {
        tr: el('tr', sel?.has(e.id) ? 'selected' : '', { 'data-extension': e.id, tabindex: '-1' }),
        lead: el('span', 'mdi mdi-puzzle-outline', { 'aria-hidden': 'true' }),
        cells: { on: el('span', `ext-state ${isOn ? 'is-on' : 'is-off'}`, { role: 'img', 'aria-label': isOn ? t('Aktiv') : t('Inaktiv') }, el('span', `mdi mdi-${isOn ? 'check-circle' : 'close-circle-outline'}`, { 'aria-hidden': 'true' })), name: t(e.name), version: e.addon?.version ?? '', maker: makerName(e), devices: devicesText(e), addin: e.addinId ?? '' },
        titles: { on: isOn ? t('Aktiv') : t('Inaktiv'), devices: devicesTip(e) },
      };
    },
  });
  function draw() {
    if (destroyed) return;
    if (!tbl) {
      tbl = createColumnTable(box, config());
      const openMenu = (e) => ctxMenu.open([
        { action: 'on', icon: 'check-circle-outline', label: t('Aktivieren') },
        { action: 'off', icon: 'close-circle-outline', label: t('Deaktivieren') },
        ...(selectedIds().some((id) => byId(id)?.addon) ? [{ action: 'remove', icon: 'delete-outline', label: t('Entfernen') }] : []),
      ], e.clientX, e.clientY, (action) => (action === 'remove' ? removeAddons() : setActive(selectedIds(), action === 'on')), { target: e.target });
      sel = createTableSelection(box, {
        attr: 'data-extension', parseId: (v) => v,
        onChange: () => syncActions(),
        onContextMenu: (id, e) => { e.preventDefault(); openMenu(e); },
      });
    } else tbl.update(config());
    sel.sync();
    syncActions();
  }

  async function reloadAddons() {
    const changed = await state.addons.refresh(ctx.config.api?.addons);
    ctx.memo?.extensions?.host?.endIds(changed);
    const mod = await ctx.config.modules.extensions();
    state.list = [...mod.list];
    draw();
  }
  async function withBusy(fn) {
    if (state.busy) return;
    state.busy = true;
    syncActions();
    try { await fn(); } catch (e) { await messageBox(e?.message ?? String(e), { kind: 'error', title: t('Add-on') }); } finally { state.busy = false; if (!destroyed) syncActions(); }
  }
  const installAddon = (file) => withBusy(async () => {
    const api = ctx.config.api.addons;
    const a = await api.inspect(file);
    if (state.addons.builtIn(a.id)) { await messageBox(t('„{name}“ gehört bereits fest zu dieser Suite und lässt sich nicht durch ein Add-on ersetzen.', { name: a.name }), { kind: 'warning', title: t('Add-on') }); return; }
    const text = [
      `${a.name} ${a.version}`,
      t('Für Geräte von {maker}: {devices}', { maker: a.makerName ?? a.maker, devices: a.devices.map((d) => `${d.text} (${d.application})`).join(', ') }),
      a.installed ? t('Ersetzt die installierte Version {version}.', { version: a.installed.version }) : '',
      `SHA-256: ${a.sha256}`,
      t('Ein Add-on ist ein Programm. Es kann alles, was der Editor kann: Projekte lesen und ändern und auf KNX-Geräte schreiben, für alle, die diese Suite benutzen. Die Suite prüft nicht, von wem es stammt. Nur installieren, wenn Sie der Quelle vertrauen.'),
    ].filter(Boolean).join('\n\n');
    const ok = await ask(text, { kind: 'warning', icon: 'alert-outline', title: t('Add-on installieren?'), buttons: [{ label: t('Installieren'), value: true }, { label: t('Abbrechen'), value: false, primary: true }] });
    if (!ok) return;
    await api.install(file, a.sha256);
    await reloadAddons();
    ctx.setStatus?.(t('Add-on „{name}“ {version} installiert. Andere offene Fenster bitte neu laden.', { name: a.name, version: a.version }));
  });
  const removeAddons = () => withBusy(async () => {
    const items = selectedIds().map(byId).filter((e) => e?.addon);
    if (!items.length) return;
    const ok = await ask(t('Diese Add-ons entfernen: {names}?', { names: items.map((e) => e.name).join(', ') }), { kind: 'warning', title: t('Entfernen'), buttons: [{ label: t('Entfernen'), value: true }, { label: t('Abbrechen'), value: false, primary: true }] });
    if (!ok) return;
    try { for (const e of items) await ctx.config.api.addons.remove(e.id); } finally { await reloadAddons(); }
  });

  async function load() {
    try {
      const mod = await ctx.config.modules.extensions();
      state.list = [...mod.list];
      if (mod.addons && ctx.config.api?.addons) { state.addons = mod.addons; await reloadAddons(); }
    } catch (e) { state.list ??= []; ctx.setStatus?.(e?.message ?? String(e), true); }
    draw();
    try {
      const r = await ctx.config.api?.productSearch?.manufacturers?.();
      for (const m of r?.items ?? []) state.makers.set(String(m.id).toUpperCase(), String(m.name));
      draw();
    } catch { }
  }

  const addonHint = el('p', 'settings-hint', { hidden: '', text: t('Das Installieren von Add-ons ist ausgeschaltet. Wer den Server betreibt, schaltet es mit der Umgebungsvariable OPENKNX_ADDONS=1 ein.') });
  const fileInput = el('input', '', { type: 'file', accept: ADDON_SUFFIX, hidden: '', 'data-action': 'addon-file' });
  fileInput.addEventListener('change', () => { const file = fileInput.files?.[0]; fileInput.value = ''; if (file) installAddon(file); });
  const toolbar = el('div', 'cat-toolbar', {},
    onBtn = button('extension-activate', 'check-circle-outline', t('Aktivieren'), () => setActive(selectedIds(), true)),
    offBtn = button('extension-deactivate', 'close-circle-outline', t('Deaktivieren'), () => setActive(selectedIds(), false)),
    addBtn = button('addon-install', 'puzzle-plus-outline', t('Add-on installieren …'), () => fileInput.click()),
    removeBtn = button('addon-remove', 'delete-outline', t('Entfernen'), () => removeAddons()), fileInput);
  const bar = el('div', 'cat-top settings-keyring-bar', {}, toolbar);
  barFit = createToolbarFit(toolbar, { room: () => bar.clientWidth });
  draw();
  load();
  root.append(
    sectionHead('puzzle-outline', t('Erweiterungen')),
    el('p', 'settings-hint', { text: t('Gerätespezifische Oberflächen, die als zusätzlicher Reiter direkt am Gerät erscheinen. Sie gehören zum Stand des Editors oder sind als Add-on installiert; hier lassen sie sich einzeln ein- und ausschalten.') }),
    addonHint,
    el('div', 'settings-master-list', {}, bar, box));
  return Object.assign(root, { destroy() { destroyed = true; sel?.destroy(); tbl?.destroy?.(); barFit?.destroy(); ctxMenu.destroy?.(); sel = null; tbl = null; barFit = null; } });
}
