import { visibleComs, fullValues } from '../../shared/core/upgrade.js';
import { fmt } from '../../shared/core/logic.js';
import { comFunctionText } from '../../shared/core/com-settings.js';

const detach = ({ id, oid, number, text, fn, dpt, size, prio, flags }) => structuredClone({ id, oid, number, text, fn, dpt, size, prio, flags });
const safe = (get, fallback) => { try { return get(); } catch { return fallback; } };

export function linkedComs(model, saved, keys, appId) {
  const values = fullValues(model, saved);
  const shown = visibleComs(model, values);
  const byOid = new Map();
  for (const c of Object.values(model.coms ?? {})) if (!byOid.has(c.oid)) byOid.set(c.oid, c);
  const coms = {};
  const visible = new Map();
  const texts = new Map();
  const fns = new Map();
  for (const k of keys) {
    const vis = shown.get(`_${k}`)?.com;
    const found = vis ?? byOid.get(`${appId}_${k}`);
    if (!found) continue;
    const com = detach(found);
    texts.set(k, structuredClone(safe(() => fmt(model, values, found.text ?? '', found.tpr), found.text ?? '')));
    fns.set(k, structuredClone(safe(() => comFunctionText(model, values, found), found.fn ?? '')));
    if (vis) visible.set(`_${k}`, { com }); else coms[k] = com;
  }
  return { model: { coms }, visible, texts, fns };
}
