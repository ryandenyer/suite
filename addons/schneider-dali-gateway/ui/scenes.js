import { el } from '../../../src/shared/ui/dom.js';
import { toByte, toPercent } from '../core/color.js';
import { DEFAULT_COLOR, button, check, choice, colorEditor, colorFades, heading, hint, number, row, table } from './parts.js';

export function createScenes(app) {
  let scenes = null; let original = ''; let at = 0;
  const dirty = () => !!scenes && JSON.stringify(scenes) !== original;
  const take = (s) => { scenes = s; original = JSON.stringify(s); };
  const okToDrop = async () => !dirty() || app.ask('Discard the scene changes you have not written yet?', 'Scenes');
  async function read() { if (await okToDrop()) await app.run('Read DALI scenes', async (g) => take(await g.readScenes())); }
  async function write() {
    if (!(await app.ask('Write all 16 scenes to the gateway and its DALI devices? A backup is downloaded first.', 'Write scenes'))) return;
    const ok = await app.run('Write DALI scenes', async (g, op) => {
      await app.backup(g);
      await g.writeScenes(scenes, { before: JSON.parse(original), onProgress: (n) => op.progress(undefined, undefined, `Programmed: ${n}`) });
      original = JSON.stringify(scenes);
    });
    if (ok) await app.message('The scenes were written and verified.');
  }
  function testItem(item) {
    return app.run('Test scene entry', async (g) => {
      const color = app.colorOf(item.target);
      if (!item.keepValue) {
        if (item.target < 16) await g.setGroup(item.target, item.value);
        else { const e = app.deviceOfSlot(item.target - 16); if (!e) throw new Error('No DALI device is assigned to this ECG.'); await g.setEcg(e.index, item.value); }
      }
      if (!item.keepColor && color) await g.setColor(item.target, color, item.color);
    });
  }
  function itemRow(scene, item) {
    const off = app.locked(); const ro = off || app.readOnly; const name = app.targetName(item.target); const color = app.colorOf(item.target);
    return [
      name,
      row(check('Set', !item.keepValue, (v) => { item.keepValue = !v; app.render(); }, ro), item.keepValue ? 'unchanged' : number(`Value of ${name}`, toPercent(item.value), { min: 0, max: 100, unit: '%' }, (v) => { item.value = toByte(v); app.render(); }, ro)),
      color ? row(check('Set', !item.keepColor, (v) => { item.keepColor = !v; app.render(); }, ro), item.keepColor ? 'unchanged' : colorEditor(`Colour of ${name}`, color, item.color, (b) => { item.color = b; app.render(); }, ro)) : '–',
      row(button('play', 'Test', () => testItem(item), off), button('delete-outline', 'Remove', () => { scene.items.splice(scene.items.indexOf(item), 1); app.render(); }, ro)),
    ];
  }
  return {
    dirty,
    render() {
      const off = app.locked(); const ro = off || app.readOnly;
      const bar = row(button('refresh', 'Read scenes', read, off), button('upload', 'Write scenes', write, ro || !dirty()), button('undo', 'Discard scene changes', () => { take(JSON.parse(original)); app.render(); }, off || !dirty()));
      if (!scenes) return [bar, hint('Read the scenes stored in the gateway. Reading changes nothing.')];
      const s = scenes[at];
      const free = app.targets().filter((t) => !s.items.some((i) => i.target === t));
      const add = (t) => { if (t < 0) return; const c = app.colorOf(t); s.items.push({ target: t, value: 255, color: c ? [...DEFAULT_COLOR[c]] : [0, 0, 0, 0], keepColor: false, keepValue: false }); s.items.sort((a, b) => a.target - b.target); app.render(); };
      return [bar, row(
        choice('Scene', scenes.map((x) => [x.index, `Scene ${x.index + 1} (${x.items.length})`]), at, (v) => { at = v; app.render(); }, off),
        'KNX scene', number('KNX scene number', s.knx, { min: 1, max: 64 }, (v) => { s.knx = v; app.render(); }, ro),
        'Colour fade', choice('Colour fade time', colorFades(s.fade), s.fade, (v) => { s.fade = v; app.render(); }, ro),
        choice('Add a light to the scene', [[-1, 'Add light…'], ...free.map((t) => [t, app.targetName(t)])], -1, add, ro),
        button('play', 'Recall scene on gateway', () => app.run('Test scene', (g) => g.testScene(s.index)), off),
      ), dirty() ? hint('Changes not written yet. "Recall scene" uses the scene stored in the gateway; "Test" uses the values shown here.') : '',
      el('section', '', {}, heading(`Scene ${s.index + 1}`), s.items.length ? table(['Light', 'Value', 'Colour', ''], s.items.map((i) => itemRow(s, i))) : hint('This scene is empty.'))];
    },
  };
}
