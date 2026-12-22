import { PROP, FIRST_OBJECT } from '../core/protocol.js';
export function fakeGateway({ stuck = false, echoMismatch = true, ignoreSync = false, replaceError = 0 } = {}) {
  const mem = Object.fromEntries(Object.values(PROP).map((p) => [p.pid, new Uint8Array(p.size * p.count)]));
  const ends = { [PROP.sceneEntry.pid]: 1, [PROP.templateEvent.pid]: 1 }; // current element count of the lists
  const ecg = mem[203]; const log = [];
  for (let i = 0; i < 64; i++) ecg.set([255, 0, 255, 255], i * 4);
  mem[214].fill(255); mem[225].fill(255);
  for (let i = 0; i < 16; i++) mem[228][i] = i + 1;
  const add = (i, group, slot) => { ecg.set([8, 2, group, slot], i * 4); mem[204].set([0x12, 0x34, i, 1, 0x96, 0x0a, 0x87, 0x19], i * 8); mem[205].set([0, i === 0 ? 2 : 0, 254, 255, 3], i * 5); };
  add(0, 1, 1); add(1, 0, 0);
  const refuse = (code) => { throw Object.assign(new Error(code), { data: { code } }); };
  return { mem, log, add, bus: {
    async propRead({ obj, pid, start, count, elemSize }) {
      if (obj !== FIRST_OBJECT || !mem[pid]) throw new Error('address');
      if (ends[pid] && start + count - 1 > ends[pid]) refuse('propRefused');
      return mem[pid].slice((start - 1) * elemSize, (start - 1 + count) * elemSize);
    },
    async propWrite({ obj, pid, start, elemSize, data }) {
      if (!(data instanceof Uint8Array) || !data.length || obj !== FIRST_OBJECT || data.length % elemSize || !mem[pid]) throw new Error('address');
      const cmd = pid === 218 || pid === 227;
      log.push([pid, ...(cmd ? data : [])]);
      mem[pid].set(data, (start - 1) * elemSize);
      if (ends[pid]) ends[pid] = start - 1 + data.length / elemSize;
      if (pid === 218) {
        if (data[0] === 24 && !ignoreSync) for (let i = 0; i < 64; i++) if (ecg[i * 4 + 2] !== 255) { ecg[i * 4 + 3] = mem[224][i * 2]; ecg[i * 4 + 2] = mem[224][i * 2 + 1]; }
        if (data[0] === 2) add(2, data[2] ? data[2] - 1 : 32, data[2] ? 2 : 255);
        if (data[0] === 28) ecg.set([255, 0, 255, 255], data[1] * 4);
        if (!stuck) mem[218].set(data[0] === 19 && replaceError ? [255, replaceError, 0] : [0, 0, 1]);
      }
      if (cmd && echoMismatch) refuse('propVerify');
    },
  } };
}
