import { ECG_COUNT, GROUP_COUNT } from './protocol.js';

export const SCENE_COUNT = 16;
export const SCENE_ENTRY = 8;
export const MAX_SCENE_ENTRIES = SCENE_COUNT * ECG_COUNT;
export const TARGETS = GROUP_COUNT + ECG_COUNT; // 0-15 groups, 16-79 ECG slots

// The raw colour bytes are kept, so an entry nobody edits is written back unchanged.
export function decodeScenes(fades, knx, entries) {
  const scenes = Array.from({ length: SCENE_COUNT }, (_, index) => ({ index, fade: fades[index], knx: knx[index] >= 1 && knx[index] <= 64 ? knx[index] : index + 1, items: [] }));
  for (let o = 0; o + SCENE_ENTRY <= entries.length; o += SCENE_ENTRY) {
    if (entries[o] === 255) break;
    if (entries[o] >= SCENE_COUNT || entries[o + 1] >= TARGETS) continue;
    scenes[entries[o]].items.push({ target: entries[o + 1], value: entries[o + 2], color: [...entries.slice(o + 3, o + 7)], keepColor: !!(entries[o + 7] & 1), keepValue: !!(entries[o + 7] & 2) });
  }
  return scenes;
}
export function encodeScenes(scenes) {
  const fail = (text) => { throw Object.assign(new Error(text), { code: 'scenes' }); };
  if (scenes.length !== SCENE_COUNT) fail('Invalid scene list.');
  const used = new Map();
  const rows = [];
  for (const s of scenes) {
    if (!(s.knx >= 1 && s.knx <= 64)) fail(`Scene ${s.index + 1}: the KNX scene number must be 1 to 64.`);
    if (used.has(s.knx)) fail(`Scenes ${used.get(s.knx) + 1} and ${s.index + 1} use the same KNX scene number ${s.knx}.`);
    used.set(s.knx, s.index);
    const targets = new Set();
    for (const i of [...s.items].sort((a, b) => a.target - b.target)) {
      if (targets.has(i.target)) fail(`Scene ${s.index + 1} contains the same light twice.`);
      targets.add(i.target);
      rows.push([s.index, i.target, i.value, ...i.color, (i.keepColor ? 1 : 0) | (i.keepValue ? 2 : 0)]);
    }
  }
  if (rows.length > MAX_SCENE_ENTRIES) fail('Too many scene entries.');
  if (rows.length < MAX_SCENE_ENTRIES) rows.push(Array(SCENE_ENTRY).fill(255));
  return { fades: Uint8Array.from(scenes, (s) => s.fade), knx: Uint8Array.from(scenes, (s) => s.knx), entries: Uint8Array.from(rows.flat()) };
}
