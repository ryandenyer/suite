
const iriPart = (s) => s.replace(/[\u0000-\u0020<>"{}|^`\\%#]/g, (c) => (c === '%' ? c : `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`));

export const shortId = (id) => { const s = String(id ?? ''); const at = s.startsWith('P-') ? s.indexOf('_') : -1; return at < 0 ? s : s.slice(at + 1); };
export const prj = (id) => `prj:${iriPart(id)}`;
export const prjShort = (id) => prj(shortId(id));

export const idNumber = (id) => Number(/(\d+)$/.exec(String(id ?? ''))?.[1] ?? Infinity);
export const byIdNumber = (a, b) => idNumber(a.id) - idNumber(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const NO_TIME = '0001-01-01T00:00:00.0000000';

export function xsdTime(text) {
  const m = /^\s*(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)(?:\.(\d+))?\s*(Z|[+-]\d\d:?\d\d)?\s*$/i.exec(String(text ?? ''));
  if (!m || m[1] === '0001-01-01') return NO_TIME;
  const zone = m[4] && !/^z$/i.test(m[4]) ? `${m[4].slice(0, 3)}:${m[4].slice(-2)}` : 'Z';
  const ms = Date.parse(`${m[1]}T${m[2]}${zone}`);
  if (!Number.isFinite(ms)) return NO_TIME;
  return `${new Date(ms).toISOString().slice(0, 19)}.${(m[3] ?? '').slice(0, 7).padEnd(7, '0')}Z`;
}

export function addressText({ areaAddress: a, lineAddress: l, address: d }) {
  if (!Number.isInteger(a) || !Number.isInteger(l)) return '-.-.-';
  return Number.isInteger(d) ? ((a << 12) | (l << 8) | d).toString(16).toUpperCase().padStart(4, '0') : `${a}.${l}.-`;
}

export function wholeNumber(text, max = 65535) {
  const s = String(text ?? '').trim();
  const n = s === '' ? NaN : Math.trunc(Number(s));
  return n >= 0 && n <= max ? String(n) : null;
}

export const boolText = (v) => (v ? 'True' : 'False');

export function guidOf(bytes) {
  const h = [...bytes.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0'));
  const part = (...i) => i.map((x) => h[x]).join('');
  return [part(3, 2, 1, 0), part(5, 4), part(7, 6), part(8, 9), part(10, 11, 12, 13, 14, 15)].join('-');
}
