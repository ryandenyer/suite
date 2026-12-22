import { GROUP_SINGLE, GROUP_UNASSIGNED, MISSING, isGroup, isSlot } from './protocol.js';

const fail = (code, text) => Object.assign(new Error(text), { code });

// changes: Map(short address -> ECG slot, or null to unassign). groupOfSlot: slot -> GroupAssign parameter.
export function planCommission(ecgs, changes, groupOfSlot) {
  const next = ecgs.map((e) => ({ ...e }));
  for (const [index, slot] of changes) {
    const e = next[index];
    if (!e?.present) throw fail('missing', `DALI device ${index} is not present on the gateway.`);
    if (slot === null) { e.slot = MISSING; e.group = GROUP_UNASSIGNED; continue; }
    if (!isSlot(slot)) throw fail('slot', `Invalid ECG number for DALI device ${index}.`);
    const group = groupOfSlot(slot);
    if (!isGroup(group) && group !== GROUP_SINGLE) throw fail('noGroup', `ECG ${slot + 1} has no group. Choose a group or "Single ECG" first.`);
    e.slot = slot;
    e.group = group;
  }
  const used = new Map();
  for (const e of next) {
    if (!e.present || !isSlot(e.slot) || e.group === GROUP_UNASSIGNED) continue;
    if (used.has(e.slot)) throw fail('duplicate', `ECG ${e.slot + 1} is used by DALI devices ${used.get(e.slot)} and ${e.index}.`);
    used.set(e.slot, e.index);
  }
  return next;
}

export function differences(expected, actual) {
  return expected.filter((e, i) => {
    const a = actual[i];
    if (!e.present && !a.present) return false;
    return e.present !== a.present || e.group !== a.group || (e.group !== GROUP_UNASSIGNED && e.slot !== a.slot);
  }).map((e) => e.index);
}
