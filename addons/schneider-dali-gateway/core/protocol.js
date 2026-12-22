// Property protocol of the Schneider SpaceLogic KNX DALI Gateway Basic Plus (MTN6725-0003 / -0004).
// All tables live in the channel's application object and start at element 1.
export const ECG_COUNT = 64;
export const GROUP_COUNT = 16;
export const GROUP_SINGLE = 16;
export const GROUP_UNASSIGNED = 32;
export const MISSING = 255;
export const FIRST_OBJECT = 6;

export const PROP = Object.freeze({
  ecg: { pid: 203, size: 4, count: ECG_COUNT },
  ecgStatic: { pid: 204, size: 8, count: ECG_COUNT },
  ecgStatus: { pid: 205, size: 5, count: ECG_COUNT },
  groupStatus: { pid: 208, size: 8, count: GROUP_COUNT },
  groupFailure: { pid: 209, size: 6, count: GROUP_COUNT },
  groupHours: { pid: 206, size: 6, count: GROUP_COUNT },
  sceneFade: { pid: 212, size: 1, count: 16 },
  sceneEntry: { pid: 214, size: 8, count: 1024 },
  sceneKnx: { pid: 228, size: 1, count: 16 },
  templateEvent: { pid: 225, size: 10, count: 300 },
  templateMembers: { pid: 226, size: 10, count: 16 },
  extCommand: { pid: 227, size: 8, count: 1 },
  command: { pid: 218, size: 3, count: 1 },
  commission: { pid: 224, size: 2, count: ECG_COUNT },
});

export const CMD = Object.freeze({ newInstallation: 1, postInstallation: 2, blink: 4, testScene: 7, setGroup: 8, setAll: 10, setEcg: 11, easyReplace: 19, pluginSync: 24, sceneSync: 25, reset: 26, colorSync: 27, removeShortAddress: 28, converterInhibit: 29 });

const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
export const isGroup = (g) => Number.isInteger(g) && g >= 0 && g < GROUP_COUNT;
export const isSlot = (s) => Number.isInteger(s) && s >= 0 && s < ECG_COUNT;
const validGroup = (g) => isGroup(g) || g === GROUP_SINGLE || g === GROUP_UNASSIGNED;

export function checkLength(bytes, prop) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== prop.size * prop.count) throw Object.assign(new Error(`Unexpected reply length for property ${prop.pid}: ${bytes?.length ?? 'none'}`), { code: 'badLength' });
  return bytes;
}

// Index = DALI short address; slot = ECG number in the ETS application (0-based).
export function decodeEcgs(bytes) {
  checkLength(bytes, PROP.ecg);
  return Array.from({ length: ECG_COUNT }, (_, index) => {
    const o = index * PROP.ecg.size;
    const group = validGroup(bytes[o + 2]) ? bytes[o + 2] : MISSING;
    const slot = group !== MISSING && isSlot(bytes[o + 3]) ? bytes[o + 3] : MISSING;
    return { index, type: bytes[o], subType: bytes[o + 1], group, slot, present: group !== MISSING, assigned: slot !== MISSING && (isGroup(group) || group === GROUP_SINGLE) };
  });
}

export function decodeStatic(bytes) {
  checkLength(bytes, PROP.ecgStatic);
  return Array.from({ length: ECG_COUNT }, (_, i) => {
    const o = i * PROP.ecgStatic.size;
    return { longAddress: hex(bytes[o]) + hex(bytes[o + 1]) + hex(bytes[o + 2]), minValue: bytes[o + 3], minKelvin: u16le(bytes, o + 4), maxKelvin: u16le(bytes, o + 6) };
  });
}

export function decodeStatus(bytes) {
  checkLength(bytes, PROP.ecgStatus);
  return Array.from({ length: ECG_COUNT }, (_, i) => {
    const o = i * PROP.ecgStatus.size;
    const a = bytes[o + 1];
    return { lampError: !!(a & 1), ecgError: !!(a & 2), converterError: !!(a & 4), lifetime: !!(a & 8), daliValue: bytes[o + 2], percent: Math.round(bytes[o + 3] * 100 / 255) };
  });
}

export function decodeGroups(status, failure, hours) {
  checkLength(status, PROP.groupStatus);
  checkLength(failure, PROP.groupFailure);
  checkLength(hours, PROP.groupHours);
  return Array.from({ length: GROUP_COUNT }, (_, index) => {
    const s = index * PROP.groupStatus.size;
    const f = index * PROP.groupFailure.size;
    const h = index * PROP.groupHours.size;
    const runHours = (hours[h] | (hours[h + 1] << 8) | (hours[h + 2] << 16)) + hours[h + 3] * 0x1000000;
    return { index, runHours: runHours < 1200000 && u16le(hours, h + 4) < 3600 ? runHours : null, percent: Math.round(status[s + 3] * 100 / 255), ecgs: failure[f], converters: failure[f + 1], lampFailures: failure[f + 2], ecgFailures: failure[f + 3], converterFailures: failure[f + 4] };
  });
}

export function encodeCommission(ecgs) {
  if (ecgs.length !== ECG_COUNT) throw new RangeError('ecgs');
  const out = new Uint8Array(ECG_COUNT * PROP.commission.size);
  ecgs.forEach((e, i) => { out[i * 2] = isSlot(e.slot) ? e.slot : MISSING; out[i * 2 + 1] = validGroup(e.group) ? e.group : MISSING; });
  return out;
}

export function typeText({ type, subType }) {
  const names = { 0: 'Fluorescent', 1: 'Emergency', 2: 'Discharge', 3: 'Low voltage', 4: 'Incandescent', 5: 'Converter', 6: 'LED', 7: 'Relay', 8: 'Colour' };
  if (type === 8) {
    const modes = [[1, 'XY'], [2, 'TC'], [4, 'PC'], [8, 'RGBW']].filter(([bit]) => subType & bit).map(([, n]) => n);
    return `DT8${modes.length ? ` ${modes.join('/')}` : ''}`;
  }
  return `DT${type & 0xf} ${names[type & 0xf] ?? ''}`.trim();
}
