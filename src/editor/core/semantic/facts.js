import { decode } from '../../../shared/core/xml.js';

const CHUNK = 1 << 20;
const TAG = /^([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function scanTags(bytes, on) {
  const text = new TextDecoder('utf-8');
  let rest = '';
  let comment = false;
  const piece = (s) => {
    if (comment || s.startsWith('!--')) { comment = !s.includes('-->', comment ? 0 : 3); return; }
    const name = /^[\w:.-]*/.exec(s)[0];
    const fn = Object.hasOwn(on, name) ? on[name] : null;
    const m = fn && TAG.exec(s);
    if (!m) return;
    const attrs = Object.create(null);
    for (const [, k, a, b] of m[2].matchAll(ATTR)) attrs[k] = decode(a ?? b);
    fn(attrs);
  };
  for (let at = 0; at < bytes.length || at === 0; at += CHUNK) {
    const end = Math.min(at + CHUNK, bytes.length);
    const s = rest + text.decode(bytes.subarray(at, end), { stream: end < bytes.length });
    let open = s.indexOf('<');
    for (let next; open >= 0 && (next = s.indexOf('<', open + 1)) >= 0; open = next) piece(s.slice(open + 1, next));
    rest = open < 0 ? '' : s.slice(open);
  }
  if (rest) piece(rest.slice(1));
}

function translations(wanted) {
  const langs = new Map();
  let cur = null;
  let ref = null;
  return {
    on: {
      Language: (a) => { cur = langs.get(a.Identifier) ?? langs.set(a.Identifier, Object.create(null)).get(a.Identifier); },
      TranslationElement: (a) => { ref = wanted(a.RefId) ? a.RefId : null; },
      Translation: (a) => { if (cur && ref !== null) cur[`${ref}|${a.AttributeName}`] = a.Text; },
    },
    in(lang) {
      const w = String(lang ?? '').toLowerCase();
      const base = w.split('-')[0];
      const names = [...langs.keys()];
      const hit = w ? names.find((l) => l.toLowerCase() === w) ?? names.find((l) => l.toLowerCase().split('-')[0] === base) : undefined;
      const tr = hit === undefined ? null : langs.get(hit);
      return (id, attr, original) => tr?.[`${id}|${attr}`] ?? original ?? '';
    },
  };
}

export function readApplicationFacts(bytes, appId, lang) {
  let head = null;
  const refIds = [];
  const types = Object.create(null);
  const sized = [];
  let inside = false;
  const tr = translations((id) => id === appId);
  scanTags(bytes, {
    ApplicationProgram: (a) => { inside = a.Id === appId; if (inside) head = a; },
    ComObject: (a) => { if (inside && a.DatapointType) types[a.Id] = a.DatapointType; },
    ComObjectRef: (a) => {
      if (!inside || !a.Id) return;
      refIds.push(a.Id);
      if (a.ObjectSize !== undefined && a.DatapointType === undefined) sized.push(a);
    },
    ...tr.on,
  });
  if (!head) return null;
  const text = tr.in(lang);
  return { name: text(appId, 'Name', head.Name), description: text(appId, 'VisibleDescription', head.VisibleDescription), number: head.ApplicationNumber ?? null, version: head.ApplicationVersion ?? null, refIds,
    baseTypes: Object.fromEntries(sized.filter((a) => types[a.RefId]).map((a) => [a.Id, types[a.RefId]])) };
}

export function readHardwareFacts(bytes, lang) {
  const products = Object.create(null);
  const programs = Object.create(null);
  const ids = new Set();
  let hardware = null;
  let owner = null;
  const tr = translations((id) => ids.has(id));
  scanTags(bytes, {
    Hardware: (a) => { if (a.Id) hardware = a; owner = null; },
    Product: (a) => { ids.add(a.Id); owner = products[a.Id] = { text: a.Text, description: a.VisibleDescription, orderNumber: a.OrderNumber ?? '', status: null, busCurrent: hardware?.BusCurrent ?? null }; },
    Hardware2Program: (a) => { owner = programs[a.Id] = { media: String(a.MediumTypes ?? '').split(/\s+/).filter(Boolean), status: null }; },
    RegistrationInfo: (a) => { if (owner) owner.status = a.RegistrationStatus ?? null; },
    ...tr.on,
  });
  const text = tr.in(lang);
  for (const [id, p] of Object.entries(products)) { p.text = text(id, 'Text', p.text); p.description = text(id, 'VisibleDescription', p.description); }
  return { products, programs };
}

export function readMasterFacts(bytes) {
  const manufacturers = Object.create(null);
  const media = Object.create(null);
  scanTags(bytes, { Manufacturer: (a) => { if (a.Id) manufacturers[a.Id] = a.Name ?? ''; }, MediumType: (a) => { if (a.Id) media[a.Id] = a.Text ?? a.Name ?? ''; } });
  return { manufacturers, media };
}
