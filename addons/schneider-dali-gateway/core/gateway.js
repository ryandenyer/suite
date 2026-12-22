import { CMD, FIRST_OBJECT, PROP, checkLength, decodeEcgs, decodeGroups, decodeStatic, decodeStatus, encodeCommission } from './protocol.js';
import { differences } from './plan.js';
import { decodeScenes, encodeScenes } from './scenes.js';
import { decodeTemplates, encodeTemplates } from './templates.js';

const fail = (code, text) => Object.assign(new Error(text), { code });
const codeOf = (e) => e?.data?.code ?? e?.code;
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(fail('canceled', 'Cancelled.')); return; }
  const stop = () => { clearTimeout(timer); reject(fail('canceled', 'Cancelled.')); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  signal?.addEventListener('abort', stop, { once: true });
});
const REPLACE_ERRORS = { 7: 'No failed ECG was found.', 8: 'More than one ECG has failed.', 9: 'No new ECG was found.', 10: 'The new ECG has a different type from the failed one.', 11: 'More than one new ECG was found.' };
const BLOCK = 16;
const MAX_WRITE = 4000; // the Suite accepts at most 4096 bytes per call

export function createGateway(bus, { channel = 0, signal = null, sleep = wait, now = () => Date.now() } = {}) {
  const obj = FIRST_OBJECT + channel;
  const stopped = () => { if (signal?.aborted) throw fail('canceled', 'Cancelled.'); };
  const readBlock = (p, start, count) => { stopped(); return bus.propRead({ obj, pid: p.pid, start, count, elemSize: p.size }); };
  const read = async (p) => checkLength(await readBlock(p, 1, p.count), p);
  // Reads a list up to its end marker. The gateway may refuse elements after the end.
  async function readList(p, isEnd) {
    const out = [];
    for (let start = 1; start <= p.count;) {
      const count = Math.min(BLOCK, p.count - start + 1);
      let b;
      try { b = await readBlock(p, start, count); } catch (e) {
        if (codeOf(e) !== 'propRefused') throw e;
        b = null;
      }
      if (!b) {
        for (let i = 0; i < count; i++) {
          let one;
          try { one = await readBlock(p, start + i, 1); } catch (e) { if (codeOf(e) === 'propRefused' && start + i > 1) return Uint8Array.from(out); throw e; }
          out.push(...one);
          if (isEnd(one)) return Uint8Array.from(out);
        }
      } else {
        for (let i = 0; i < count; i++) { const one = b.subarray(i * p.size, (i + 1) * p.size); out.push(...one); if (isEnd(one)) return Uint8Array.from(out); }
      }
      start += count;
    }
    return Uint8Array.from(out);
  }
  async function write(p, bytes) {
    const step = Math.floor(MAX_WRITE / p.size) * p.size;
    for (let at = 0; at < bytes.length; at += step) await bus.propWrite({ obj, pid: p.pid, start: at / p.size + 1, elemSize: p.size, data: bytes.slice(at, at + step) });
  }
  async function send(p, bytes) {
    // The gateway may answer a command with its state instead of an echo; only that mismatch is acceptable.
    try { await bus.propWrite({ obj, pid: p.pid, start: 1, elemSize: p.size, data: Uint8Array.from(bytes) }); } catch (e) { if (codeOf(e) !== 'propVerify') throw e; }
  }
  const command = (cmd, p1 = 0, p2 = 0) => send(PROP.command, [cmd, p1, p2]);
  const extCommand = (func, value, target, index) => send(PROP.extCommand, [func, ...value, target, index, 0]);
  // First byte: 0 = finished, 255 = failed, anything else = running.
  async function finish(seconds, onProgress, errors = {}) {
    const until = now() + seconds * 1000;
    for (;;) {
      await sleep(5000, signal);
      const r = await read(PROP.command);
      onProgress?.(r[1], r[2]);
      if (r[0] === 0) return;
      if (r[0] === 255) throw fail('gateway', errors[r[1]] ?? `The gateway reported an error (${r[1]}, ${r[2]}).`);
      if (now() >= until) throw fail('timeout', 'The gateway did not finish in time. Read it again before you change anything.');
    }
  }
  async function sync(next, onProgress) {
    await write(PROP.commission, encodeCommission(next));
    await sleep(500, signal);
    await command(CMD.pluginSync);
    await finish(180, onProgress);
    const wrong = differences(next, decodeEcgs(await read(PROP.ecg)));
    if (wrong.length) throw fail('verify', `Verification failed for DALI device ${wrong.join(', ')}.`);
  }
  // Old firmware has no KNX scene table; then scene n is KNX scene n. Writing scenes starts with that table, so it fails before anything changes.
  const readSceneKnx = () => read(PROP.sceneKnx).catch((e) => { if (codeOf(e) !== 'propRefused') throw e; return Uint8Array.from({ length: 16 }, (_, i) => i + 1); });
  const readSceneRaw = async () => ({ sceneFades: await read(PROP.sceneFade), sceneKnx: await readSceneKnx(), sceneEntries: await readList(PROP.sceneEntry, (e) => e[0] === 255) });
  const readTemplateRaw = async () => ({ templateMembers: await read(PROP.templateMembers), templateEvents: await readList(PROP.templateEvent, (e) => e[0] >= 16) });
  async function writeSceneRaw(r) { await write(PROP.sceneKnx, r.sceneKnx); await sleep(500, signal); await write(PROP.sceneFade, r.sceneFades); await sleep(500, signal); await write(PROP.sceneEntry, r.sceneEntries); }
  async function writeTemplateRaw(r) { await write(PROP.templateEvent, r.templateEvents); await sleep(500, signal); await write(PROP.templateMembers, r.templateMembers); }

  return {
    async snapshot() {
      const ecg = await read(PROP.ecg);
      const statics = decodeStatic(await read(PROP.ecgStatic));
      const status = decodeStatus(await read(PROP.ecgStatus));
      const groups = decodeGroups(await read(PROP.groupStatus), await read(PROP.groupFailure), await read(PROP.groupHours));
      return { ecgs: decodeEcgs(ecg).map((e, i) => ({ ...e, ...statics[i], ...status[i] })), groups };
    },
    // KNX version property of the device object: 5 bits main, 5 bits middle, 6 bits low.
    async firmware() {
      try { const b = await bus.propRead({ obj: 0, pid: 25, start: 1, count: 1, elemSize: 2 }); return `${b[0] >> 3}.${((b[0] & 7) << 2) | (b[1] >> 6)}.${b[1] & 63}`; } catch (e) { if (codeOf(e) === 'propRefused') return null; throw e; }
    },
    async readAll() { return { ecg: await read(PROP.ecg), ecgStatic: await read(PROP.ecgStatic), ...(await readSceneRaw()), ...(await readTemplateRaw()) }; },
    // group: 0 = none, otherwise the group number (1-16) for everything found.
    async findNew({ keepMissing = true, deleteForeign = false, group = 0, onProgress } = {}) { await command(CMD.postInstallation, (keepMissing ? 1 : 0) | (deleteForeign ? 2 : 0), group); await finish(300, onProgress); },
    async newInstallation({ group = 0, onProgress } = {}) { await command(CMD.newInstallation, 0, group); await finish(300, onProgress); },
    async easyReplace({ onProgress } = {}) { await command(CMD.easyReplace); await finish(60, onProgress, REPLACE_ERRORS); },
    async commission(before, next, { onProgress } = {}) {
      if (differences(before, decodeEcgs(await read(PROP.ecg))).length) throw fail('changed', 'The gateway has changed since the last read. Read it again and repeat your changes.');
      await sync(next, onProgress);
    },
    async readScenes() { const r = await readSceneRaw(); return decodeScenes(r.sceneFades, r.sceneKnx, r.sceneEntries); },
    async writeScenes(scenes, { before = null, onProgress } = {}) {
      const e = encodeScenes(scenes);
      const readBack = async () => { const r = await readSceneRaw(); return JSON.stringify(decodeScenes(r.sceneFades, r.sceneKnx, r.sceneEntries)); };
      if (before && await readBack() !== JSON.stringify(before)) throw fail('changed', 'The scenes in the gateway have changed since the last read. Read them again and repeat your changes.');
      await writeSceneRaw({ sceneFades: e.fades, sceneKnx: e.knx, sceneEntries: e.entries });
      await sleep(500, signal); await command(CMD.sceneSync); await finish(180, onProgress);
      if (await readBack() !== JSON.stringify(decodeScenes(e.fades, e.knx, e.entries))) throw fail('verify', 'Verification failed: the gateway returns different scenes from those written.');
    },
    async readTemplates() { const r = await readTemplateRaw(); return decodeTemplates(r.templateEvents, r.templateMembers); },
    async writeTemplates(templates, { before = null, onProgress } = {}) {
      const e = encodeTemplates(templates);
      const readBack = async () => { const r = await readTemplateRaw(); return JSON.stringify(decodeTemplates(r.templateEvents, r.templateMembers)); };
      if (before && await readBack() !== JSON.stringify(before)) throw fail('changed', 'The time templates in the gateway have changed since the last read. Read them again and repeat your changes.');
      await writeTemplateRaw({ templateEvents: e.events, templateMembers: e.members });
      await sleep(500, signal); await command(CMD.colorSync); await finish(180, onProgress);
      if (await readBack() !== JSON.stringify(decodeTemplates(e.events, e.members))) throw fail('verify', 'Verification failed: the gateway returns different time templates from those written.');
    },
    async restore(raw, { onProgress, onStep = () => {} } = {}) {
      onStep('DALI devices');
      await write(PROP.ecgStatic, raw.ecgStatic); await write(PROP.ecg, raw.ecg); await sleep(1000, signal);
      await sync(decodeEcgs(raw.ecg), onProgress);
      onStep('Scenes'); await sleep(1000, signal); await writeSceneRaw(raw);
      onStep('Time templates'); await sleep(1000, signal); await writeTemplateRaw(raw);
      onStep('Restarting the gateway'); await sleep(2000, signal); await command(CMD.reset);
    },
    deleteEcg: (index) => command(CMD.removeShortAddress, index),
    inhibitConverters: () => command(CMD.converterInhibit),
    blinkEcg: (index, on) => command(CMD.blink, index | (on ? 0x40 : 0x80)),
    blinkGroup: (index, on) => command(CMD.blink, index | (on ? 0 : 0x80)),
    blinkAll: (on) => command(CMD.blink, on ? 255 : 128),
    setEcg: (index, value) => command(CMD.setEcg, index, value),
    setGroup: (index, value) => command(CMD.setGroup, index, value),
    switchAll: (on) => command(CMD.setAll, on ? 255 : 0),
    testScene: (index) => command(CMD.testScene, index),
    setColor: (target, code, value) => extCommand(code, value, target < 16 ? 2 : 1, target < 16 ? target : target - 16),
    // Applies a template function to all members of the template; its member list is written first, as the gateway uses that.
    async testTemplate(template, event) {
      const { members } = encodeTemplates([{ ...template, events: [] }]);
      const at = template.index * 10;
      await bus.propWrite({ obj, pid: PROP.templateMembers.pid, start: template.index + 1, elemSize: 10, data: members.slice(at, at + 10) });
      await extCommand(event.func, event.value, 0, template.index);
    },
  };
}
