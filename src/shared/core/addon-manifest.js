import { EXTENSION_ID_RE } from '../extensions/shared/descriptor.js';

export const ADDON_API = 1;
export const ADDON_MANIFEST = 'addon.json';
export const ADDON_SCRIPT = 'addon.js';
export const ADDON_SUFFIX = '.suiteapp';
export const ADDON_FILE_MAX = 5 * 1024 * 1024;
export const ADDON_UNPACKED_MAX = 20 * 1024 * 1024;

const MAKER_RE = /^M-[0-9A-F]{4}$/;
const APPLICATION_RE = /^M-[0-9A-F]{4}_A-[0-9A-F]{4}(-[0-9A-F-]*)?$/;
const VERSION_RE = /^\d{1,5}(\.\d{1,5}){1,3}$/;
const ICON_RE = /^[a-z0-9-]{1,60}$/;
const text = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;

export function addonManifestErrors(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return [ADDON_MANIFEST];
  const bad = [];
  if (typeof m.id !== 'string' || !EXTENSION_ID_RE.test(m.id) || m.id.length > 60) bad.push('id');
  if (!text(m.name, 100)) bad.push('name');
  if (typeof m.version !== 'string' || !VERSION_RE.test(m.version)) bad.push('version');
  if (!MAKER_RE.test(String(m.maker ?? ''))) bad.push('maker');
  if (m.makerName !== undefined && !text(m.makerName, 100)) bad.push('makerName');
  if (!Array.isArray(m.devices) || !m.devices.length || m.devices.length > 200
    || !m.devices.every((d) => d && typeof d.application === 'string' && d.application.length <= 60 && APPLICATION_RE.test(d.application) && text(d.text, 200))) bad.push('devices');
  if (!text(m.tab?.title, 40) || !ICON_RE.test(String(m.tab?.icon ?? ''))) bad.push('tab');
  return bad;
}

export function cleanAddonManifest(m) {
  return {
    api: m.api, id: m.id, name: m.name.trim(), version: m.version, maker: m.maker, ...(m.makerName && { makerName: m.makerName.trim() }),
    devices: m.devices.map((d) => ({ application: d.application, text: d.text })), tab: { title: m.tab.title, icon: m.tab.icon },
  };
}
