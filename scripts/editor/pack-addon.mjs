import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import { zipSync, strToU8 } from 'fflate';
import { repoRoot } from '../../src/shared/repo/root.mjs';
import { isMain } from '../../src/shared/repo/main.mjs';
import { ADDON_API, ADDON_MANIFEST, ADDON_SCRIPT, ADDON_SUFFIX, addonManifestErrors, cleanAddonManifest } from '../../src/shared/core/addon-manifest.js';

const root = repoRoot(import.meta.url);

export async function packAddon(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, ADDON_MANIFEST), 'utf8'));
  const errors = addonManifestErrors(manifest);
  if (manifest.api !== ADDON_API) errors.unshift('api');
  if (errors.length) throw new Error(`${ADDON_MANIFEST}: ${errors.join(', ')}`);
  const r = await esbuild.build({
    absWorkingDir: root, entryPoints: [path.resolve(dir, 'index.js')], bundle: true, format: 'cjs', platform: 'browser', target: 'esnext',
    minify: true, legalComments: 'inline', write: false, logLevel: 'silent',
  });
  const file = (text) => [strToU8(text), { mtime: new Date(1980, 0, 1), level: 9 }];
  const bytes = zipSync({
    [ADDON_MANIFEST]: file(`${JSON.stringify(cleanAddonManifest(manifest), null, 2)}\n`), [ADDON_SCRIPT]: file(r.outputFiles[0].text),
    LICENSE: file(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')),
  });
  return { bytes, name: `${manifest.id}-${manifest.version}${ADDON_SUFFIX}` };
}

if (isMain(import.meta.url)) {
  const [dir, out = path.join(root, 'build', 'addons')] = process.argv.slice(2);
  if (!dir) { console.error('node scripts/editor/pack-addon.mjs <add-on folder> [output folder]'); process.exit(1); }
  const { bytes, name } = await packAddon(path.resolve(dir));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, name), bytes);
  console.log(`${path.join(out, name)} (${bytes.length} bytes)`);
}
