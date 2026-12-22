import { ECG_COUNT, GROUP_UNASSIGNED } from './protocol.js';

// The ECG parameters exist once per module instance; instance k belongs to ECG k (instance 1 may carry no suffix).
export function slotOfRef(ref) {
  const m = /_MI-(\d+)/.exec(ref);
  const n = m ? Number(m[1]) : 1;
  return n >= 1 && n <= ECG_COUNT ? n - 1 : null;
}

export function readSlots(groupParams, nameParams) {
  const slots = Array.from({ length: ECG_COUNT }, (_, index) => ({ index, ref: null, group: GROUP_UNASSIGNED, name: '' }));
  for (const p of groupParams) { const s = slotOfRef(p.ref); if (s !== null) { slots[s].ref = p.ref; slots[s].group = Number(p.value); } }
  for (const p of nameParams) { const s = slotOfRef(p.ref); if (s !== null) slots[s].name = String(p.value ?? ''); }
  return slots;
}
