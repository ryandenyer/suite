import { el } from '../../../src/shared/ui/dom.js';
import { COLOR, COLOR_FADES, decodeColor, encodeColor } from '../core/color.js';

export const row = (...children) => el('div', '', { style: 'display:flex;flex-wrap:wrap;gap:6px;align-items:center' }, ...children);
export const heading = (text) => el('h3', '', { text, style: 'margin:0 0 6px' });
export const hint = (text) => el('p', 'settings-hint', { text, style: 'margin:0' });
export function button(icon, label, fn, disabled = false) {
  const b = el('button', 'tool-btn', { type: 'button' }, el('span', `mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('span', 'tool-btn-text', { text: label }));
  b.disabled = disabled;
  b.addEventListener('click', fn);
  return b;
}
const cell = 'padding:4px 8px;border-bottom:1px solid var(--color-line);text-align:left';
export const table = (heads, rows) => el('div', '', { style: 'overflow-x:auto' }, el('table', '', { style: 'border-collapse:collapse;width:100%' },
  el('thead', '', {}, el('tr', '', {}, ...heads.map((h) => el('th', '', { text: h, scope: 'col', style: cell })))),
  el('tbody', '', {}, ...rows.map((cells) => el('tr', '', {}, ...cells.map((c) => { const td = el('td', '', { style: cell }); td.append(c); return td; }))))));
export function choice(label, options, value, fn, disabled = false) {
  const s = el('select', '', { 'aria-label': label });
  for (const [v, text] of options) { const o = el('option', '', { value: String(v), text }); o.selected = v === value; s.append(o); }
  s.disabled = disabled;
  s.addEventListener('change', () => fn(Number(s.value)));
  return s;
}
export function number(label, value, { min, max, step = 1, unit = '' }, fn, disabled = false) {
  const i = el('input', '', { type: 'number', 'aria-label': label, min: String(min), max: String(max), step: String(step), style: 'width:5.5em' });
  i.value = String(value);
  i.disabled = disabled;
  i.addEventListener('change', () => {
    const n = i.value === '' ? NaN : Number(i.value);
    if (!Number.isFinite(n)) { i.value = String(value); return; }
    value = Math.min(max, Math.max(min, step === 1 ? Math.round(n) : n));
    i.value = String(value);
    fn(value);
  });
  return el('span', '', {}, i, unit ? ` ${unit}` : '');
}
export function check(label, value, fn, disabled = false) {
  const i = el('input', '', { type: 'checkbox' });
  i.checked = value;
  i.disabled = disabled;
  i.addEventListener('change', () => fn(i.checked));
  return el('label', '', { style: 'display:inline-flex;gap:4px;align-items:center' }, i, label);
}
const FIELDS = {
  [COLOR.temperature]: [['kelvin', '', 1000, 20000, 1, 'K']],
  [COLOR.xy]: [['x', 'x', 0, 1, 0.001], ['y', 'y', 0, 1, 0.001]],
  [COLOR.rgb]: [['r', 'R', 0, 255], ['g', 'G', 0, 255], ['b', 'B', 0, 255]],
  [COLOR.rgbw]: [['r', 'R', 0, 255], ['g', 'G', 0, 255], ['b', 'B', 0, 255], ['w', 'W', 0, 255]],
  [COLOR.hsv]: [['h', 'H', 0, 360, 1, '°'], ['s', 'S', 0, 100, 1, '%'], ['v', 'V', 0, 100, 1, '%']],
  [COLOR.hsvw]: [['h', 'H', 0, 360, 1, '°'], ['s', 'S', 0, 100, 1, '%'], ['v', 'V', 0, 100, 1, '%'], ['w', 'W', 0, 255]],
};
// Edits the four raw colour bytes; they stay untouched until a field is changed.
export function colorEditor(label, code, bytes, fn, disabled) {
  const now = decodeColor(code, bytes);
  return row(...(FIELDS[code] ?? []).map(([key, name, min, max, step = 1, unit]) => el('span', '', {}, name ? `${name} ` : '', number(`${label} ${name || 'colour temperature'}`, now[key], { min, max, step, unit }, (v) => { now[key] = v; fn(encodeColor(code, now)); }, disabled))));
}
export const DEFAULT_COLOR = { [COLOR.temperature]: [0xb8, 0x0b, 0, 0], [COLOR.xy]: [0x7a, 0x54, 0x7a, 0x54], [COLOR.rgb]: [255, 255, 255, 0], [COLOR.rgbw]: [255, 255, 255, 0], [COLOR.hsv]: [0, 0, 255, 0], [COLOR.hsvw]: [0, 0, 255, 0] };
export const withCurrent = (options, value, text = (v) => `Unknown (${v})`) => (options.some(([v]) => v === value) ? options : [...options, [value, text(value)]]);
export const colorFades = (value) => withCurrent(COLOR_FADES, value);
