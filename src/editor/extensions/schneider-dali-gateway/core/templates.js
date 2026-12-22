import { TARGETS } from './scenes.js';

export const TEMPLATE_COUNT = 16;
export const EVENT_SIZE = 10;
export const MAX_EVENTS = 300;
export const FUNC = Object.freeze({ value: 1, min: 2, max: 3, temperature: 4, xy: 5, rgbw: 6, rgb: 7, hsv: 8, hsvw: 9, maxOn: 16, scene: 17 });
export const FUNC_NAMES = Object.freeze([[1, 'Set value'], [2, 'Minimum value'], [3, 'Maximum value'], [4, 'Colour temperature'], [5, 'Colour XY'], [6, 'Colour RGBW'], [7, 'Colour RGB'], [8, 'Colour HSV'], [9, 'Colour HSVW'], [16, 'Maximum switch-on value'], [17, 'Call scene']]);
export const isColorFunc = (f) => f >= 4 && f <= 9;
export const hasFade = (f) => f === FUNC.value || isColorFunc(f);

export function decodeTemplates(events, members) {
  const out = Array.from({ length: TEMPLATE_COUNT }, (_, index) => {
    const m = members.slice(index * EVENT_SIZE, (index + 1) * EVENT_SIZE);
    return { index, mode: 1, overwritable: false, members: Array.from({ length: TARGETS }, (_, t) => t).filter((t) => m[t >> 3] & (1 << (t & 7))), events: [] };
  });
  for (let o = 0; o + EVENT_SIZE <= events.length; o += EVENT_SIZE) {
    const e = events.slice(o, o + EVENT_SIZE);
    if (e[0] >= TEMPLATE_COUNT) break;
    if (e[1] === 0 || e[1] > 17) continue;
    const t = out[e[0]];
    if (!t.events.length) { t.mode = Math.min(2, e[9] >> 6); t.overwritable = !!(e[9] & 0x20); }
    t.events.push({ func: e[1], value: [...e.slice(2, 6)], fade: e[6], days: e[7] & 0x7f, hour: Math.min(23, e[8] & 0x1f), minute: Math.min(59, (e[9] & 7) | ((e[8] & 0xe0) >> 2)) });
  }
  return out;
}
export function encodeTemplates(templates) {
  const rows = [];
  const members = new Uint8Array(TEMPLATE_COUNT * EVENT_SIZE);
  for (const t of templates) {
    for (const m of t.members) members[t.index * EVENT_SIZE + (m >> 3)] |= 1 << (m & 7);
    for (const e of t.events) rows.push({ t, e });
  }
  if (rows.length > MAX_EVENTS) throw Object.assign(new Error(`At most ${MAX_EVENTS} template entries are possible.`), { code: 'templates' });
  rows.sort((a, b) => a.e.hour - b.e.hour || a.e.minute - b.e.minute || a.e.func - b.e.func);
  const bytes = rows.map(({ t, e }) => [t.index, e.func, ...e.value, hasFade(e.func) ? e.fade : 0, e.days, (e.hour & 0x1f) | ((e.minute << 2) & 0xe0), (e.minute & 7) | (t.overwritable ? 0x20 : 0) | (t.mode << 6)]);
  if (bytes.length < MAX_EVENTS) bytes.push(Array(EVENT_SIZE).fill(255));
  return { events: Uint8Array.from(bytes.flat()), members };
}
