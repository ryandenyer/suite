import { el } from '../../../src/shared/ui/dom.js';
import { GROUP_COUNT, GROUP_SINGLE, GROUP_UNASSIGNED, MISSING, isGroup, typeText } from '../core/protocol.js';
import { createGateway } from '../core/gateway.js';
import { planCommission } from '../core/plan.js';
import { readSlots, slotOfRef } from '../core/slots.js';
import { groupColor } from '../core/color.js';
import { makeBackup, parseBackup } from '../core/backup.js';
import { button, choice, heading, hint, row, table } from './parts.js';
import { createScenes } from './scenes.js';
import { createTemplates } from './templates.js';
import { createNames } from './names.js';

export function mountDali(host, context) {
  let alive = true;
  let busy = false;
  let data = null;
  let slots = [];
  let groupNames = [];
  let groups = [];
  let groupColors = [];
  let firmware = null;
  let page = 'devices';
  const changes = new Map();

  const root = el('div', 'dali-view', { style: 'display:flex;flex-direction:column;gap:12px;padding:12px;overflow:auto;height:100%;box-sizing:border-box' });
  host.append(root);
  const readBtn = button('refresh', 'Read gateway', () => run('Read DALI gateway', load));
  const findBtn = button('magnify-plus-outline', 'Find new devices', findNew);
  const resetBtn = button('restart-alert', 'New installation', newInstallation);
  const replaceBtn = button('swap-horizontal', 'Easy Replace', easyReplace);
  const backupBtn = button('content-save-outline', 'Save backup', () => run('Save DALI backup', backup));
  const restoreBtn = button('backup-restore', 'Restore backup', restore);
  const inhibitBtn = button('battery-off-outline', 'Inhibit converters', inhibit);
  const allButtons = [['lightbulb-group-outline', 'All on', (g) => g.switchAll(true)], ['lightbulb-group-off-outline', 'All off', (g) => g.switchAll(false)], ['lightbulb-alert-outline', 'Blink all', (g) => g.blinkAll(true)], ['stop', 'Stop blinking', (g) => g.blinkAll(false)]].map(([i, l, f]) => button(i, l, () => single(f)));
  const applyBtn = button('upload', 'Apply to gateway', apply);
  const discardBtn = button('undo', 'Discard', () => { changes.clear(); render(); });
  const note = el('p', 'settings-hint', { role: 'status', style: 'margin:0' });
  const body = el('div', '', { style: 'display:flex;flex-direction:column;gap:16px' });
  const PAGES = [['devices', 'Devices and groups'], ['scenes', 'Scenes'], ['templates', 'Time templates'], ['names', 'Names']];
  const pageButtons = PAGES.map(([id, text]) => { const b = el('button', 'tool-btn', { type: 'button', role: 'tab', text }); b.addEventListener('click', () => { page = id; render(); }); return b; });
  const deviceBar = el('div', '', { style: 'display:flex;flex-direction:column;gap:6px' }, row(findBtn, applyBtn, discardBtn, replaceBtn, resetBtn), row(...allButtons, inhibitBtn, backupBtn, restoreBtn));
  root.append(el('div', '', { role: 'tablist', style: 'display:flex;flex-wrap:wrap;gap:6px;align-items:center' }, readBtn, ...pageButtons), deviceBar, note, body);

  const locked = () => busy || !!context.device.busy?.();
  const showError = (e) => context.dialog.message(e?.message ?? String(e), { kind: 'error' });
  const groupText = (g) => (isGroup(g) ? `Group ${g + 1}${groupNames[g] ? ` – ${groupNames[g]}` : ''}` : g === GROUP_SINGLE ? 'Single ECG' : 'Not assigned');

  async function run(title, fn) {
    if (locked()) return false;
    busy = true; render();
    let op = null; let session = null; let end = 'error'; let summary = '';
    try {
      if ((await context.device.settle?.()) === false) return false;
      op = context.operation.start(title);
      session = await context.bus.open();
      await fn(createGateway(session, { signal: op.signal }), op);
      end = 'done';
      return true;
    } catch (e) {
      if (e?.code === 'canceled') { end = 'cancelled'; summary = 'Stopped waiting. The gateway may still be working.'; } else { summary = e?.message ?? String(e); await showError(e); }
      return false;
    } finally {
      await session?.close().catch(() => {});
      op?.end(end, summary);
      busy = false;
      if (alive) render();
    }
  }

  async function loadSlots() {
    const names = ['DCE1-GroupAssign', 'DCE1-Description', 'DCA1-Description', 'DCE1-ECGType', 'DCE1-ColourControlType', 'DCA1-CC-ColourControlType', 'DCA1-CC-RGBInputTypeU', 'DCA1-CC-RGBWInputTypeU'];
    const [groupParams, nameParams, groupNameParams, types, ecgColors, colors, rgb, rgbw] = await Promise.all(names.map((n) => context.params.list({ names: [n] })));
    const byIndex = (list) => { const out = []; for (const p of list) { const i = slotOfRef(p.ref); if (i !== null && (out[i] === undefined || p.active)) out[i] = p; } return out; };
    slots = readSlots(groupParams, nameParams);
    const t = byIndex(types); const ec = byIndex(ecgColors); const nameRefs = byIndex(nameParams);
    slots.forEach((s, i) => { s.nameRef = nameRefs[i]?.ref ?? null; s.type = t[i] ? Number(t[i].value) : null; s.color = s.type === 8 && ec[i] ? Number(ec[i].value) : null; });
    const gn = byIndex(groupNameParams); const gc = byIndex(colors); const gr = byIndex(rgb); const gw = byIndex(rgbw);
    groups = Array.from({ length: GROUP_COUNT }, (_, g) => ({ ref: gn[g]?.ref ?? null, name: String(gn[g]?.value ?? '') }));
    groupNames = groups.map((g) => g.name);
    groupColors = Array.from({ length: GROUP_COUNT }, (_, g) => (gc[g]?.active ? groupColor(gc[g].value, gr[g]?.value, gw[g]?.value) : null));
  }
  async function load(gateway) {
    await loadSlots();
    firmware = await gateway.firmware();
    const next = await gateway.snapshot();
    data = { ...next, at: new Date() };
    changes.clear();
  }
  async function backup(gateway) {
    const savedAt = new Date().toISOString();
    const text = makeBackup(await gateway.readAll(), { device: context.device.address(), application: context.device.application, savedAt });
    context.file.save({ name: `dali-gateway-${context.device.address()}-${savedAt.replace(/[:.]/g, '-')}.json`, type: 'application/json', bytes: new TextEncoder().encode(text) });
  }
  const groupField = { key: 'group', label: 'Assign found devices to', type: 'select', value: '0', options: [['0', 'No group'], ...Array.from({ length: GROUP_COUNT }, (_, g) => [String(g + 1), `Group ${g + 1}`])].map(([value, label]) => ({ value, label })) };

  async function findNew() {
    const v = await context.dialog.form({ title: 'Find new devices', icon: 'magnify-plus-outline', okLabel: 'Search', text: 'Searches the DALI line for new devices. The lights may flicker or switch, and this can take up to 5 minutes. A backup is downloaded first.', fields: [
      { key: 'keep', label: 'Keep known devices that do not answer', type: 'checkbox', value: true },
      { key: 'foreign', label: 'Delete short addresses programmed by other tools', type: 'checkbox', value: false },
      groupField] });
    if (!v) return;
    await run('Find new DALI devices', async (gateway, op) => {
      await backup(gateway);
      await gateway.findNew({ keepMissing: v.keep, deleteForeign: v.foreign, group: Number(v.group), onProgress: (removed, found) => op.progress(undefined, undefined, `Found: ${found}, removed: ${removed}`) });
      await load(gateway);
    });
  }
  async function newInstallation() {
    const v = await context.dialog.form({ title: 'New installation', icon: 'restart-alert', kind: 'danger', safeCancel: true, okLabel: 'Continue', text: 'The gateway discards all DALI addresses and every device must be identified and assigned again. Your lights stop responding to KNX until that is done. To add a device, use "Find new devices" instead. A backup is downloaded first.', fields: [groupField] });
    if (!v) return;
    if (!(await ask('Really discard all DALI addresses?', 'New installation'))) return;
    await run('DALI new installation', async (gateway, op) => {
      await backup(gateway);
      await gateway.newInstallation({ group: Number(v.group), onProgress: (found) => op.progress(undefined, undefined, `Found: ${found}`) });
      await load(gateway);
    });
  }
  async function easyReplace() {
    if (!(await ask('Replace one failed ECG? First fit the new ECG, of the same type, in place of the failed one. The gateway gives it the old address, group and scenes. This works only with exactly one failed and one new ECG. A backup is downloaded first.', 'Easy Replace'))) return;
    const ok = await run('DALI Easy Replace', async (gateway) => { await backup(gateway); await gateway.easyReplace(); await load(gateway); });
    if (ok) await context.dialog.message('The ECG was replaced.');
  }
  async function restore() {
    const file = await context.file.open({ accept: '.json,application/json' });
    if (!file) return;
    let b;
    try { b = parseBackup(await file.text(), context.device.application); } catch (e) { await showError(e); return; }
    if (!(await ask(`Restore the backup of ${b.device}, saved ${new Date(b.savedAt).toLocaleString()}? It replaces all DALI assignments, scenes and time templates in the gateway, which then restarts. The current state is downloaded first.`, 'Restore backup'))) return;
    const ok = await run('Restore DALI backup', async (gateway, op) => { await backup(gateway); await gateway.restore(b.raw, { onStep: (text) => op.progress(undefined, undefined, text) }); data = null; changes.clear(); });
    if (ok) await context.dialog.message('The backup was restored and the gateway is restarting. Wait about 30 seconds, then read the gateway again.');
  }
  async function inhibit() {
    if (await ask('Inhibit all emergency lighting converters? After a power failure they then do not switch to emergency mode for up to 15 minutes. This is meant for work on the installation.', 'Inhibit converters')) await single((g) => g.inhibitConverters());
  }
  async function deleteDevice(e) {
    if (!(await ask(`Delete the short address of DALI device ${e.index} (${e.longAddress})? The gateway forgets the device until you find it again with "Find new devices". A backup is downloaded first.`, 'Delete device'))) return;
    await run('Delete DALI device', async (gateway, op) => { await backup(gateway); await gateway.deleteEcg(e.index); await new Promise((r) => { setTimeout(r, 2000); }); op.progress(undefined, undefined, 'Reading'); await load(gateway); if (data.ecgs[e.index].present) throw new Error('The gateway still lists this device. Read it again in a moment.'); });
  }
  async function apply() {
    if (!data || !changes.size) return;
    let next;
    try { next = planCommission(data.ecgs, changes, (s) => slots[s].group); } catch (e) { await showError(e); return; }
    const lines = [...changes.keys()].map((i) => `DALI ${i} → ${next[i].slot === MISSING ? 'not assigned' : `ECG ${next[i].slot + 1}, ${groupText(next[i].group)}`}`);
    if (!(await context.dialog.ask(`Write these assignments to the gateway? A backup is downloaded first.\n\n${lines.join('\n')}`, { title: 'Apply to gateway' }))) return;
    const ok = await run('Commission DALI devices', async (gateway, op) => {
      await backup(gateway);
      await gateway.commission(data.ecgs, next, { onProgress: (n) => op.progress(undefined, undefined, `Commissioned: ${n}`) });
      await load(gateway);
    });
    if (ok) await context.dialog.message('The assignments were written and verified. If you changed a group, also program the application of the gateway so its parameters match.');
  }
  const ask = async (text, title) => !!(await context.dialog.ask(text, { title }));
  async function setParam(ref, value, label) {
    try { await context.params.set({ refs: { [ref]: value } }, { label }); await loadSlots(); } catch (e) { await showError(e); }
    render();
  }
  // Scenes and templates address a group (0-15) or an ECG slot (16-79).
  const app = {
    ask, run, backup, render: () => render(), locked, setParam,
    get readOnly() { return context.readOnly; },
    message: (t) => context.dialog.message(t),
    names: () => ({ groups, slots: slots.map((s) => ({ ref: s.nameRef, name: s.name })) }),
    targets: () => [...Array.from({ length: GROUP_COUNT }, (_, g) => g).filter((g) => groupNames[g] || slots.some((s) => s.group === g)), ...slots.filter((s) => s.group === GROUP_SINGLE).map((s) => s.index + GROUP_COUNT)],
    targetName: (t) => (t < GROUP_COUNT ? groupText(t) : `ECG ${t - GROUP_COUNT + 1}${slots[t - GROUP_COUNT]?.name ? ` – ${slots[t - GROUP_COUNT].name}` : ''}`),
    colorOf: (t) => (t < GROUP_COUNT ? groupColors[t] : slots[t - GROUP_COUNT]?.color) ?? null,
    deviceOfSlot: (slot) => data?.ecgs.find((e) => e.assigned && e.slot === slot) ?? null,
  };
  const pages = { scenes: createScenes(app), templates: createTemplates(app), names: createNames(app) };
  async function single(fn) { await run('DALI test', fn); }

  async function setSlotGroup(index, slot, value) {
    const s = slots[slot];
    if (s.group === value) return;
    if (s.ref === null) { await showError(new Error(`The group parameter of ECG ${slot + 1} was not found.`)); render(); return; }
    if ((isGroup(s.group) || s.group === GROUP_SINGLE) && !(await context.dialog.ask(`Change ECG ${slot + 1} from "${groupText(s.group)}" to "${groupText(value)}"? Group addresses linked to objects that disappear may be unlinked. You can undo this in the project.`, { title: 'Change group' }))) { render(); return; }
    try { await context.params.set({ refs: { [s.ref]: value } }, { label: 'DALI group assignment' }); await loadSlots(); changes.set(index, slot); } catch (e) { await showError(e); }
    render();
  }

  function stateText(e) {
    const bad = [e.lampError && 'Lamp failure', e.ecgError && 'ECG failure', e.converterError && 'Converter failure', e.lifetime && 'Lifetime exceeded'].filter(Boolean);
    return bad.join(', ') || 'OK';
  }
  function deviceRow(e) {
    const slot = changes.has(e.index) ? changes.get(e.index) : (e.assigned ? e.slot : null);
    const s = slot === null ? null : slots[slot];
    const slotOptions = [[-1, 'Not assigned'], ...slots.map((x) => [x.index, `ECG ${x.index + 1}${x.name ? ` – ${x.name}` : ''}`])];
    const groupOptions = [[GROUP_UNASSIGNED, 'Choose…'], [GROUP_SINGLE, 'Single ECG'], ...Array.from({ length: GROUP_COUNT }, (_, g) => [g, groupText(g)])];
    const flags = [changes.has(e.index) && 'Not applied yet', !changes.has(e.index) && s && s.group !== e.group && `Gateway: ${groupText(e.group)}`, s && s.type !== null && s.type !== e.type && 'ECG type in the project differs'].filter(Boolean).join(', ');
    const act = (icon, label, fn) => button(icon, label, () => single(fn), locked());
    const ro = locked() || context.readOnly;
    return [
      String(e.index), e.longAddress, typeText(e) + ((e.type === 8 && e.subType & 2) ? ` (${e.minKelvin}–${e.maxKelvin} K)` : ''), `${e.percent} %`, stateText(e),
      choice(`ECG for DALI device ${e.index}`, slotOptions, slot ?? -1, (v) => { changes.set(e.index, v < 0 ? null : v); render(); }, ro),
      s ? choice(`Group of ECG ${slot + 1}`, groupOptions, s.group, (v) => { if (v === GROUP_UNASSIGNED) render(); else setSlotGroup(e.index, slot, v); }, ro) : '–',
      flags,
      el('span', '', { style: 'display:flex;gap:4px' }, act('lightbulb-alert-outline', 'Blink', (g) => g.blinkEcg(e.index, true)), act('stop', 'Stop', (g) => g.blinkEcg(e.index, false)), act('lightbulb-on-outline', 'On', (g) => g.setEcg(e.index, 255)), act('lightbulb-off-outline', 'Off', (g) => g.setEcg(e.index, 0)), button('delete-outline', 'Delete', () => deleteDevice(e), ro)),
    ];
  }

  function render() {
    if (!alive) return;
    const off = locked();
    readBtn.disabled = off;
    pageButtons.forEach((b, i) => { const id = PAGES[i][0]; b.setAttribute('aria-selected', String(id === page)); b.style.fontWeight = id === page ? '700' : ''; b.style.textDecoration = id === page ? 'underline' : ''; b.textContent = PAGES[i][1] + (pages[id]?.dirty() ? ' *' : ''); });
    deviceBar.hidden = page !== 'devices'; deviceBar.style.display = page === 'devices' ? 'flex' : 'none';
    for (const b of [replaceBtn, restoreBtn, inhibitBtn]) b.disabled = off || context.readOnly;
    for (const b of [...allButtons, backupBtn]) b.disabled = off;
    findBtn.disabled = off || context.readOnly;
    resetBtn.disabled = off || context.readOnly;
    applyBtn.disabled = off || context.readOnly || !changes.size;
    discardBtn.disabled = off || !changes.size;
    note.textContent = busy ? 'Working…' : data ? `Last read: ${data.at.toLocaleTimeString()}.${firmware ? ` Gateway firmware ${firmware}.` : ''} ${changes.size ? `${changes.size} change(s) not applied.` : ''}` : 'Read the gateway to see its DALI devices and groups. Reading changes nothing.';
    body.replaceChildren();
    if (!data) return;
    if (page !== 'devices') { body.append(...pages[page].render()); return; }
    const present = data.ecgs.filter((e) => e.present);
    const devices = el('section', '', {}, heading(`DALI devices (${present.length})`));
    devices.append(present.length ? table(['DALI', 'Long address', 'Type', 'Level', 'State', 'ECG', 'Group', 'Note', 'Test'], present.map(deviceRow)) : hint('The gateway knows no DALI devices. Use "Find new devices".'));
    const used = data.groups.filter((g) => g.ecgs || g.converters || groupNames[g.index]);
    const section = el('section', '', {}, heading('Groups'));
    section.append(used.length ? table(['Group', 'Level', 'Hours', 'ECGs', 'Lamp failures', 'ECG failures', 'Converter failures', 'Test'], used.map((g) => {
      const act = (icon, label, fn) => button(icon, label, () => single(fn), off);
      return [groupText(g.index), `${g.percent} %`, g.runHours === null ? '–' : String(g.runHours), String(g.ecgs), String(g.lampFailures), String(g.ecgFailures), String(g.converterFailures), el('span', '', { style: 'display:flex;gap:4px' }, act('lightbulb-alert-outline', 'Blink', (x) => x.blinkGroup(g.index, true)), act('stop', 'Stop', (x) => x.blinkGroup(g.index, false)), act('lightbulb-on-outline', 'On', (x) => x.setGroup(g.index, 255)), act('lightbulb-off-outline', 'Off', (x) => x.setGroup(g.index, 0)))];
    })) : hint('No groups in use.'));
    body.append(devices, section);
  }

  const offParams = context.params.onChange(() => { if (data && !busy) loadSlots().then(render, () => {}); });
  const offContext = context.onContextChange?.(() => render());
  render();
  return { destroy() { alive = false; offParams?.(); offContext?.(); root.remove(); } };
}
