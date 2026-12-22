import { PROP } from './protocol.js';
import { MAX_SCENE_ENTRIES, SCENE_COUNT, SCENE_ENTRY } from './scenes.js';
import { EVENT_SIZE, MAX_EVENTS, TEMPLATE_COUNT } from './templates.js';

const FORMAT = 'openknx-dali-backup';
const toHex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const FIELDS = { ecg: [PROP.ecg.size * PROP.ecg.count], ecgStatic: [PROP.ecgStatic.size * PROP.ecgStatic.count], sceneFades: [SCENE_COUNT], sceneKnx: [SCENE_COUNT], sceneEntries: [null, SCENE_ENTRY, MAX_SCENE_ENTRIES], templateEvents: [null, EVENT_SIZE, MAX_EVENTS], templateMembers: [TEMPLATE_COUNT * EVENT_SIZE] };

export function makeBackup(raw, info) {
  return JSON.stringify({ format: FORMAT, version: 2, ...info, data: Object.fromEntries(Object.keys(FIELDS).map((k) => [k, toHex(raw[k])])) }, null, 2);
}
export function parseBackup(text, application) {
  const bad = (t) => Object.assign(new Error(t), { code: 'backup' });
  let j;
  try { j = JSON.parse(text); } catch { throw bad('This is not a DALI backup file.'); }
  if (j?.format !== FORMAT || j.version !== 2) throw bad('This backup cannot be restored. Only complete backups made with this version of the DALI tab can.');
  if (j.application !== application) throw bad('The backup belongs to a different gateway application.');
  const raw = {};
  for (const [k, [size, unit, max]] of Object.entries(FIELDS)) {
    const h = j.data?.[k];
    if (typeof h !== 'string' || h.length % 2 || !/^[0-9a-f]*$/.test(h)) throw bad(`The backup is damaged (${k}).`);
    const b = Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
    if (size !== null ? b.length !== size : (!b.length || b.length % unit || b.length > unit * max)) throw bad(`The backup is damaged (${k}).`);
    raw[k] = b;
  }
  return { raw, device: j.device, savedAt: j.savedAt };
}
