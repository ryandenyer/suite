import { isNoMoreConnections } from '../../core/bus-status-text.js';

const idOf = (a) => JSON.stringify([a.user, a.password]);

export function accessChain(list) {
  const seen = new Map();
  const out = [];
  for (const a of list) {
    if (!a) continue;
    const at = seen.get(idOf(a));
    if (at === undefined) { seen.set(idOf(a), out.length); out.push(a); continue; }
    const tunnels = [...new Set([...(out[at].tunnels ?? []), ...(a.tunnels ?? [])])];
    out[at] = { ...out[at], ...(tunnels.length && { tunnels }), ...(a.entered && { entered: true }) };
  }
  if (!out.length) return null;
  const { alternatives: _a, ...first } = out[0];
  return out.length > 1 ? { ...first, alternatives: out.slice(1) } : first;
}

export const accessList = (first) => (first ? [first, ...(first.alternatives ?? [])] : []);

export const CLOSE_WAIT_MS = 500;
export const closeSecure = (socket) => new Promise((resolve) => {
  const timer = setTimeout(resolve, CLOSE_WAIT_MS);
  try { socket.close(() => { clearTimeout(timer); resolve(); }); } catch { clearTimeout(timer); resolve(); }
});

function rankOf(a, slots) {
  if (a.demoted) return slots.length + 2;
  const free = slots.findIndex((s) => s.free && a.tunnels?.includes(s.address));
  if (free >= 0) return free;
  return slots.length + (slots.some((s) => a.tunnels?.includes(s.address)) ? 1 : 0);
}

export function busyInfo(accesses, slots) {
  const users = [...new Set(accesses.map((a) => a.user))].sort((x, y) => x - y);
  if (!slots?.length) return { users };
  const tunnels = slots.map(({ address, free }) => { const own = accesses.find((a) => a.tunnels?.includes(address)); return { address, free, ...(own && { user: own.user }) }; });
  return { users, tunnels, noAccess: tunnels.filter((x) => x.free && x.user === undefined).map((x) => x.address) };
}

export async function tryAccesses(first, open, { stopped = () => null, occupancy = null } = {}) {
  const wrong = [];
  const busy = [];
  let rest = accessList(first);
  let slots = null;
  let loginError = null;
  let busyError = null;
  let ask = false;
  const checkStop = () => { const e = stopped(); if (e) throw e; };
  try {
    checkStop();
    try { slots = (await occupancy?.()) ?? null; } catch { slots = null; }
    if (slots) rest = rest.map((x) => [rankOf(x, slots), x]).sort((x, y) => x[0] - y[0]).map(([, x]) => x);
    while (rest.length) {
      const a = rest.shift();
      const { user } = a;
      if (!a.entered && busy.some((b) => b.user === user)) continue;
      checkStop();
      try {
        const done = await open(a);
        a.accepted?.();
        return done;
      } catch (e) {
        if (e?.code === 'secureLogin') { wrong.push(a); loginError = e; continue; }
        if (!isNoMoreConnections(e?.code, e?.detail)) throw e;
        a.accepted?.();
        busy.push(a);
        busyError = e;
      }
    }
    checkStop();
    if (busyError) {
      const info = busyInfo(busy, slots);
      busyError.params = { ...(busyError.params ?? {}), ...info };
      if (info.noAccess?.length) first.askMore?.({ users: info.users, free: info.noAccess, wrong: wrong.some((a) => a.entered) });
      throw busyError;
    }
    ask = true;
    throw loginError;
  } finally {
    for (const a of wrong) a.discard?.({ ask });
  }
}
