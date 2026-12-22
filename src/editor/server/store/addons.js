import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import AdmZip from '../../../shared/core/adm-zip-namen.js';
import { renameSync } from '../fs-retry.js';
import { zipSizes } from '../zip-limits.js';
import { dataLayout } from '../../../shared/repo/data-layout.mjs';
import { writeFileAtomicDurable } from '../../../shared/server/durable-write.js';
import { N_ } from '../../../shared/core/i18n.js';
import { EXTENSION_ID_RE } from '../../../shared/extensions/shared/descriptor.js';
import { ADDON_API, ADDON_MANIFEST, ADDON_SCRIPT, ADDON_SUFFIX, ADDON_FILE_MAX, ADDON_UNPACKED_MAX, addonManifestErrors, cleanAddonManifest } from '../../../shared/core/addon-manifest.js';
import { StoreError } from './projects/base.js';

const bad = (code, text, params = null) => new StoreError(422, text, { code }, params);
const notAnAddon = () => bad('noAddon', N_('Die Datei ist kein Suite-Add-on.'));
const validId = (id) => typeof id === 'string' && id.length <= 60 && EXTENSION_ID_RE.test(id);

export function readAddon(bytes) {
  if (bytes.length > ADDON_FILE_MAX) throw new StoreError(413, N_('Der Inhalt ist zu groß (höchstens {max} Byte)'), { code: 'tooLarge' }, { max: ADDON_FILE_MAX });
  let sizes;
  let zip;
  try { sizes = zipSizes(bytes); zip = sizes && new AdmZip(bytes); } catch { throw notAnAddon(); }
  if (!zip) throw notAnAddon();
  if (sizes.size > ADDON_UNPACKED_MAX) throw bad('tooLarge', N_('Das Add-on ist entpackt zu groß.'));
  const read = (name) => {
    const e = zip.getEntry(name);
    if (!e || e.isDirectory) throw notAnAddon();
    try { return e.getData().toString('utf8'); } catch { throw notAnAddon(); }
  };
  let raw;
  try { raw = JSON.parse(read(ADDON_MANIFEST)); } catch { throw notAnAddon(); }
  if (raw?.api !== ADDON_API) throw bad('api', N_('Das Add-on passt nicht zu dieser Version der Suite.'));
  const errors = addonManifestErrors(raw);
  if (errors.length) throw bad('manifest', N_('Die Beschreibung des Add-ons ist ungültig: {fields}'), { fields: errors.join(', ') });
  const script = read(ADDON_SCRIPT);
  if (!script.trim()) throw notAnAddon();
  return { manifest: cleanAddonManifest(raw), script, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}

export function createAddonStore({ dataDir, enabled = false, log = console.warn }) {
  const dir = dataLayout(dataDir).editor.addons;
  const fileOf = (id) => path.join(dir, `${id}${ADDON_SUFFIX}`);
  const entry = (a) => ({ ...a.manifest, sha256: a.sha256 });
  const need = () => { if (!enabled) throw new StoreError(403, N_('Add-ons sind auf diesem Server ausgeschaltet.'), { code: 'addonsOff' }); };

  function load(id) {
    let bytes;
    try { bytes = fs.readFileSync(fileOf(id)); } catch { return null; }
    try {
      const a = readAddon(bytes);
      if (a.manifest.id !== id) throw new Error(`id ${a.manifest.id}`);
      return a;
    } catch (e) { log(`Add-on ${id}: ${e.message}`); return null; }
  }

  return {
    enabled,
    list() {
      if (!enabled) return [];
      let names = [];
      try { names = fs.readdirSync(dir); } catch { return []; }
      return names.filter((n) => n.endsWith(ADDON_SUFFIX)).map((n) => n.slice(0, -ADDON_SUFFIX.length)).filter(validId).sort()
        .map(load).filter(Boolean).map(entry);
    },
    inspect(bytes) {
      need();
      const a = readAddon(bytes);
      const old = load(a.manifest.id);
      return { ...entry(a), installed: old ? { version: old.manifest.version, sha256: old.sha256 } : null };
    },
    install(bytes, sha256) {
      need();
      const a = readAddon(bytes);
      if (a.sha256 !== sha256) throw new StoreError(409, N_('Die Datei wurde seit der Prüfung geändert.'), { code: 'changed' });
      writeFileAtomicDurable(fileOf(a.manifest.id), bytes, { rename: renameSync });
      return entry(a);
    },
    script(id) {
      need();
      return validId(id) ? load(id) : null;
    },
    remove(id) {
      need();
      if (!validId(id) || !fs.existsSync(fileOf(id))) return false;
      fs.rmSync(fileOf(id));
      return true;
    },
  };
}
