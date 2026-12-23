import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { setImmediate as nextTurn } from 'node:timers/promises';
import zlib from 'node:zlib';
import { readApplicationFacts, readHardwareFacts, readMasterFacts } from '../../../core/semantic/facts.js';
import { createSemanticExport } from '../../../core/semantic/export.js';
import { writeJsonLd } from '../../../core/semantic/json-ld.js';
import { devicePoints } from '../../../core/semantic/points.js';
import { withOntology, writeTurtle } from '../../../core/semantic/turtle.js';
import { StoreError } from './base.js';
import { late } from './ctx.js';
import { deriveDevice, deriveStructure, instanceModelFor, projectModelOf } from './derive.js';
import { runInUnit } from './unit-scope.js';

export const SEMANTIC_FORMATS = Object.freeze(['jsonld', 'ttl']);
export const semanticCancelled = () => new StoreError(409, 'Export abgebrochen – es wurde nichts erzeugt.', { code: 'cancelled' });

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest();

async function ontologyText() {
  const { ONTOLOGY_BROTLI } = await import('../knx-ontology-data.js');
  return (await promisify(zlib.brotliDecompress)(Buffer.from(ONTOLOGY_BROTLI, 'base64'))).toString('utf8');
}

export function createSemantic(ctx) {
  const { appStamp, beginExport, ensureProducts, folderFiles, localizedTemplate, xmlParts } = late(ctx, 'appStamp', 'beginExport', 'ensureProducts', 'folderFiles', 'localizedTemplate', 'xmlParts');

  async function semanticJob(prj, { format, lang, program, progress = () => {}, stop = () => false }) {
    progress({ step: 'read' });
    await nextTurn();
    const { parts, structure, model, master } = runInUnit(ctx, prj, () => {
      const parts = xmlParts(prj);
      const structure = deriveStructure({ files: parts.files, catalog: parts.catalog, box: parts.box, shared: true });
      const bytes = folderFiles(prj).read('knx_master.xml');
      return { parts, structure, model: projectModelOf({ files: parts.files, structure, box: parts.box }), master: bytes ? readMasterFacts(bytes) : { manufacturers: {}, media: {} } };
    });
    const x = createSemanticExport({ model, master, sha256, program });
    const known = new Map(structure.devices.map((d) => [d.ets?.id, d]));
    const hardware = new Map();
    const apps = new Map();
    const memo = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
    const read = (name, fn) => { const b = folderFiles(prj).read(name); return b && fn(b); };

    const factsOf = (D) => {
      const hw = D.manufacturer ? memo(hardware, D.manufacturer, () => read(`${D.manufacturer}/Hardware.xml`, (b) => readHardwareFacts(b, lang))) : null;
      const d = known.get(D.id);
      const tpl = d?.pid && d.appId ? localizedTemplate(prj, d.pid, d.appId, lang) : null;
      if (!tpl) return { hardware: hw };
      const { values } = deriveDevice({ files: parts.files, structure, device: d, model: () => localizedTemplate(prj, d.pid, d.appId), box: parts.box, stamp: appStamp(prj, d.pid, d.appId), shared: true });
      const app = memo(apps, d.appId, () => read(`${d.appId.slice(0, 6)}/${d.appId}.xml`, (b) => readApplicationFacts(b, d.appId, lang)));
      return { hardware: hw, appId: d.appId, app, points: devicePoints({ model: instanceModelFor(tpl, values), saved: values, device: D }) };
    };
    const order = x.devices.map((D) => ({ D, key: `${known.get(D.id)?.pid ?? ''}|${known.get(D.id)?.appId ?? ''}` })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    let last = null;
    let done = 0;
    const free = async () => {
      const pid = last?.split('|')[0];
      if (!ctx.guest || !pid) return;
      ctx.cache.delete(`${prj}/${pid}`);
      if (ctx.heapTight()) await ctx.modelDisk.settle();
    };
    for (const { D, key } of order) {
      await nextTurn();
      if (stop()) return null;
      if (last !== null && key !== last) await free();
      if (key !== last) await (ctx.guest && ctx.heapTight() ? ctx.modelDisk.settle() : ctx.modelDisk.room());
      last = key;
      runInUnit(ctx, prj, () => x.addDevice(D, factsOf(D)));
      progress({ step: 'devices', done: ++done, total: order.length });
    }
    await free();
    progress({ step: 'pack' });
    await nextTurn();
    if (stop()) return null;
    const graph = x.finish();
    if (format === 'jsonld') return Buffer.from(writeJsonLd(graph), 'utf8');
    return Buffer.from(withOntology(writeTurtle(graph), await ontologyText()), 'utf8');
  }
  async function exportSemantic(prj, { signal = null, progress = () => {}, ...opts }) {
    await ensureProducts(prj, { signal, progress: () => progress({ step: 'read' }) });
    const end = beginExport(prj);
    try {
      const out = await semanticJob(prj, { ...opts, progress, stop: () => !!signal?.aborted });
      if (!out) throw semanticCancelled();
      return out;
    } finally { end(); }
  }
  return { exportSemantic, semanticJob };
}
