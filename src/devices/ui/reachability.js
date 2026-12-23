import { t, locale } from '../../shared/ui/i18n.js';
import { parseAddress } from '../../shared/core/line-scan.js';
import { iaText } from '../../shared/core/knxip.js';
import { addressChoice, addressProblem, connectionReason, filesChoice, UNPROGRAMMED } from './files/files-model.js';
import { foundFields, mergeFound, enrichPorts } from './devices-found.js';
import { normalizeKnxSerial } from '../core/identity.mjs';

const OCTET = '(?:0|[1-9]\\d{0,2})';
const IPV4 = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`);
export const isIp = (s) => {
  if (typeof s !== 'string' || !IPV4.test(s)) return false;
  const o = s.split('.').map(Number);
  return o.every((x) => x <= 255) && o[0] >= 1 && o[0] <= 223 && o[0] !== 127;
};

export function ipOf(node) {
  const live = node?.found ?? node?.live ?? null;
  const now = live ? foundFields(live) : null;
  const list = [...(now?.addresses ?? []), ...(node?.managed?.addresses ?? []), node?.managed?.ip];
  return list.find(isIp) ?? null;
}

function sharedUnprogrammed(state) {
  const isDefault = (a) => Boolean(a) && parseAddress(a) === UNPROGRAMMED;
  const found = mergeFound({ discovered: state?.discovered, drives: state?.drives, ports: enrichPorts(state?.serialPorts, state?.serialInfo), usb: state?.usb });
  const serials = new Set(found.map((f) => normalizeKnxSerial(f.serial)).filter(Boolean));
  const ips = new Set(found.flatMap((f) => foundFields(f).addresses));
  const keys = new Set();
  for (const f of found) if (isDefault(foundFields(f).address)) keys.add(normalizeKnxSerial(f.serial) ?? f);
  for (const m of state?.managed?.values?.() ?? []) {
    const sn = normalizeKnxSerial(m.serial);
    if (isDefault(m.pa ?? m.address) && !(sn ? serials.has(sn) : [m.ip, ...(m.addresses ?? [])].some((ip) => ip && ips.has(ip)))) keys.add(sn ?? m);
  }
  return keys.size > 1;
}

function pingIa(node, state) {
  const address = addressChoice(node).address;
  const problem = addressProblem(address);
  return problem === null || (problem === 'unprogrammed' && !sharedUnprogrammed(state)) ? parseAddress(address) : null;
}

const timeText = (at) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const entry = (state, kind, target) => (target ? state?.reachability?.get?.(`${kind}:${target}`) ?? null : null);

export function fwOf(node, state = null) {
  const live = node?.found ?? node?.live ?? null;
  const now = live ? foundFields(live) : null;
  const m = node?.managed ?? null;
  let ping = null;
  if (state?.reachability?.size) {
    const ia = pingIa(node, state);
    const e = ia !== null ? entry(state, 'knx', iaText(ia)) : null;
    if (e?.firmware) ping = e;
  }
  const order = [now, ping, m];
  const first = (k) => order.find((o) => o?.[k])?.[k] ?? null;
  return { firmware: first('firmware'), version: first('version') };
}

export function reachState(node, state = {}, found = false) {
  const live = node?.found ?? node?.live ?? null;
  const mdns = Boolean(live?.sources?.includes('mdns'));
  const ia = pingIa(node, state);
  const knx = ia !== null ? entry(state, 'knx', iaText(ia)) : null;
  const ip = entry(state, 'ip', ipOf(node));
  const parts = [];
  let ok = Boolean(found);
  let down = false;
  if (knx) {
    if (knx.reachable === true) { ok = true; parts.push(t('KNX: erreichbar')); }
    else if (knx.reachable === false) { down = true; parts.push(t('KNX: keine Antwort ({time})', { time: timeText(knx.at) })); }
  }
  if (mdns) parts.push(t('IP: über mDNS gefunden'));
  else if (ip) {
    if (ip.reachable === true) { ok = true; parts.push(t('IP: erreichbar')); }
    else if (ip.reachable === false) { down = true; parts.push(t('IP: keine Antwort ({time})', { time: timeText(ip.at) })); }
    else parts.push(t('IP: nicht prüfbar'));
  }
  if (found && !mdns) parts.push(t('Erreichbar'));
  const id = ok ? (down ? 'partial' : 'reachable') : down ? 'unreachable' : 'unknown';
  return { id, text: parts.length ? parts.join(' · ') : t('Erreichbarkeit unbekannt') };
}

export function wayStates(node, state = {}) {
  const live = node?.found ?? node?.live ?? null;
  const mdns = Boolean(live?.sources?.includes('mdns'));
  const address = addressChoice(node).address;
  const ia = pingIa(node, state);
  const way = (e, yes, no, unknown) => (e?.reachable === true ? { id: 'reachable', text: yes } : e?.reachable === false ? { id: 'unreachable', text: no(e.at) } : { id: 'unknown', text: unknown });
  const knx = ia === null && addressProblem(address) === 'unprogrammed' ? { id: 'unknown', text: t('KNX: nicht programmiert') } : ia === null ? null : way(entry(state, 'knx', iaText(ia)), t('KNX: erreichbar'), (at) => t('KNX: keine Antwort ({time})', { time: timeText(at) }), t('KNX: ungeprüft'));
  const target = ipOf(node);
  const ip = !target ? null : mdns ? { id: 'reachable', text: t('IP: über mDNS gefunden') }
    : way(entry(state, 'ip', target), t('IP: erreichbar'), (at) => t('IP: keine Antwort ({time})', { time: timeText(at) }), entry(state, 'ip', target) ? t('IP: nicht prüfbar') : t('IP: ungeprüft'));
  return { knx, ip, ipTarget: target };
}

export function pingChoice(node, state = {}, way = null) {
  const c = filesChoice(node, state);
  const ip = node?.kind === 'device' ? ipOf(node) : null;
  let address = c.target?.address ?? null;
  let hint = c.hint;
  if (node?.kind === 'device' && addressProblem(addressChoice(node).address) === 'unprogrammed') {
    const ia = pingIa(node, state);
    hint = ia === null ? t('Mehrere Geräte haben die Adresse 15.15.255 – ein Ping wäre nicht eindeutig') : connectionReason(state);
    address = hint ? null : iaText(ia);
  }
  const a = way === 'ip' ? null : address;
  const i = way === 'knx' ? null : ip;
  if (way === 'ip') return { enabled: Boolean(ip), hint: ip ? null : t('Keine IP-Adresse bekannt'), address: null, ip };
  return { enabled: Boolean(a || i), hint: a || i ? null : hint, address: a, ip: i };
}

export function pingKeys(c) {
  return [c?.address ? `knx:${iaText(parseAddress(c.address))}` : null, c?.ip ? `ip:${c.ip}` : null].filter(Boolean);
}

export function pingTargets(nodes, state = {}, way = null) {
  const requests = [];
  const seen = new Set();
  let hint = null;
  for (const n of nodes) {
    const c = pingChoice(n, state, way);
    if (!c.enabled) { if (!hint && way !== 'ip' && pingIa(n, state) !== null) hint = c.hint; continue; }
    const key = c.address ? iaText(parseAddress(c.address)) : c.ip;
    if (seen.has(key)) continue;
    seen.add(key);
    requests.push({ ...(c.address ? { address: c.address } : {}), ...(c.ip ? { ip: c.ip } : {}) });
  }
  const none = way === 'knx' ? t('Kein Gerät mit prüfbarer PA') : way === 'ip' ? t('Kein Gerät mit bekannter IP') : t('Kein Gerät mit prüfbarem Weg');
  return { requests, hint: requests.length ? null : hint ?? none };
}
