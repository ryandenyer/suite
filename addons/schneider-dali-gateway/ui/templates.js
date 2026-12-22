import { el } from '../../../src/shared/ui/dom.js';
import { VALUE_FADES, toByte, toPercent } from '../core/color.js';
import { FUNC, FUNC_NAMES, MAX_EVENTS, hasFade, isColorFunc } from '../core/templates.js';
import { DEFAULT_COLOR, button, check, choice, colorEditor, colorFades, heading, hint, number, row, table, withCurrent } from './parts.js';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MODES = [[0, 'Disabled'], [1, 'Enabled'], [2, 'Controlled by effect object']];
const two = (n) => String(n).padStart(2, '0');
const defaults = (f) => (isColorFunc(f) ? [...DEFAULT_COLOR[f]] : [f === FUNC.scene ? 0 : 255, 0, 0, 0]);

export function createTemplates(app) {
  let list = null; let original = ''; let at = 0;
  const dirty = () => !!list && JSON.stringify(list) !== original;
  const take = (t) => { list = t; original = JSON.stringify(t); };
  async function read() { if (!dirty() || await app.ask('Discard the template changes you have not written yet?', 'Time templates')) await app.run('Read DALI time templates', async (g) => take(await g.readTemplates())); }
  async function write() {
    if (!(await app.ask('Write all 16 time templates to the gateway? A backup is downloaded first.', 'Write templates'))) return;
    const ok = await app.run('Write DALI time templates', async (g, op) => {
      await app.backup(g);
      await g.writeTemplates(list, { before: JSON.parse(original), onProgress: (n) => op.progress(undefined, undefined, `Programmed: ${n}`) });
      original = JSON.stringify(list);
    });
    if (ok) await app.message('The time templates were written and verified.');
  }
  async function test(t, e) {
    if (!t.members.length) { await app.message('Choose at least one light for this template first.'); return; }
    if (!(await app.ask(`Run this entry now on the lights of template ${t.index + 1}? The gateway also stores the list of lights shown here for this template.`, 'Test template'))) return;
    await app.run('Test time template', (g) => g.testTemplate(t, e));
  }
  function eventRow(t, e) {
    const off = app.locked(); const ro = off || app.readOnly; const n = t.events.indexOf(e) + 1;
    const time = el('input', '', { type: 'time', 'aria-label': `Time of entry ${n}` });
    time.value = `${two(e.hour)}:${two(e.minute)}`; time.disabled = ro;
    time.addEventListener('change', () => { if (/^\d\d:\d\d/.test(time.value)) { e.hour = Number(time.value.slice(0, 2)); e.minute = Number(time.value.slice(3, 5)); } app.render(); });
    let value;
    if (isColorFunc(e.func)) value = colorEditor(`Entry ${n}`, e.func, e.value, (b) => { e.value = b; app.render(); }, ro);
    else if (e.func === FUNC.scene) value = number(`Scene of entry ${n}`, Math.min(15, e.value[0]) + 1, { min: 1, max: 16 }, (v) => { e.value = [v - 1, 0, 0, 0]; app.render(); }, ro);
    else value = number(`Value of entry ${n}`, toPercent(e.value[0]), { min: e.func === FUNC.maxOn ? 1 : 0, max: 100, unit: '%' }, (v) => { e.value = [toByte(v), 0, 0, 0]; app.render(); }, ro);
    return [
      time,
      row(...DAYS.map((d, i) => check(d, !!(e.days & (1 << i)), (v) => { e.days = v ? e.days | (1 << i) : e.days & ~(1 << i); app.render(); }, ro))),
      choice(`Function of entry ${n}`, FUNC_NAMES, e.func, (f) => { e.func = f; e.value = defaults(f); e.fade = 0; app.render(); }, ro),
      value,
      hasFade(e.func) ? choice(`Fade time of entry ${n}`, isColorFunc(e.func) ? colorFades(e.fade) : withCurrent(VALUE_FADES, e.fade), e.fade, (v) => { e.fade = v; app.render(); }, ro) : '–',
      row(button('play', 'Test', () => test(t, e), ro), button('content-copy', 'Copy', () => { t.events.splice(n, 0, { ...e, value: [...e.value] }); app.render(); }, ro || total() >= MAX_EVENTS), button('delete-outline', 'Remove', () => { t.events.splice(n - 1, 1); app.render(); }, ro)),
    ];
  }
  const total = () => list.reduce((n, t) => n + t.events.length, 0);
  return {
    dirty,
    render() {
      const off = app.locked(); const ro = off || app.readOnly;
      const bar = row(button('refresh', 'Read templates', read, off), button('upload', 'Write templates', write, ro || !dirty()), button('undo', 'Discard template changes', () => { take(JSON.parse(original)); app.render(); }, off || !dirty()));
      if (!list) return [bar, hint('Read the time templates stored in the gateway. Reading changes nothing.')];
      const t = list[at];
      const targets = [...new Set([...app.targets(), ...t.members])].sort((a, b) => a - b);
      return [bar, row(
        choice('Template', list.map((x) => [x.index, `Template ${x.index + 1} (${x.events.length})`]), at, (v) => { at = v; app.render(); }, off),
        choice('Template mode', MODES, t.mode, (v) => { t.mode = v; app.render(); }, ro),
        check('Can be overridden', t.overwritable, (v) => { t.overwritable = v; app.render(); }, ro),
        button('plus', 'Add entry', () => { t.events.push({ func: FUNC.value, value: defaults(FUNC.value), fade: 0, days: 127, hour: 0, minute: 0 }); app.render(); }, ro || total() >= MAX_EVENTS),
        button('sort-clock-ascending-outline', 'Sort by time', () => { t.events.sort((a, b) => a.hour - b.hour || a.minute - b.minute || a.func - b.func); app.render(); }, ro || t.events.length < 2),
        `${total()} of ${MAX_EVENTS} entries used`),
      el('section', '', {}, heading('Lights'), row(...targets.map((x) => check(app.targetName(x), t.members.includes(x), (v) => { t.members = v ? [...t.members, x].sort((a, b) => a - b) : t.members.filter((m) => m !== x); app.render(); }, ro)))),
      el('section', '', {}, heading('Schedule'), t.events.length ? table(['Time', 'Days', 'Function', 'Value', 'Fade', ''], t.events.map((e) => eventRow(t, e))) : hint('This template has no entries. The mode is only stored with at least one entry.'))];
    },
  };
}
