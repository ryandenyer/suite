import { mergeDevice, SERVICE } from '../../core/knxip.js';
import { askFrame, extendedSearchBytes } from './extended-search.js';
import { openTcpSocket } from './tcp-socket.js';

export const OCCUPANCY_MS = 1000;
export const OCCUPANCY_MAX_MS = 3 * OCCUPANCY_MS;

export async function openBoundUdp(createUdp) {
  const socket = createUdp();
  await new Promise((resolve, reject) => { socket.once('error', reject); socket.bind({ port: 0, address: '0.0.0.0', exclusive: false }, () => { socket.removeListener('error', reject); resolve(); }); });
  return socket;
}

export async function searchExtendedAt({ ip, port, protocol = null, createUdp, openTcp = openTcpSocket, timeoutMs = OCCUPANCY_MS, signal = null }) {
  let local = false;
  const openUdp = async () => { try { return await openBoundUdp(createUdp); } catch (e) { local = true; throw e; } };
  const ask = (open, bytes) => askFrame({ open, bytes, wanted: SERVICE.SEARCH_RESPONSE_EXTENDED, ip, port, timeoutMs, signal });
  const { udp, tcp } = extendedSearchBytes();
  let r = protocol === 'tcp' ? null : await ask(openUdp, udp);
  if (!r && protocol !== 'udp' && !signal?.aborted) r = await ask(() => openTcp({ ip, port, timing: { connectMs: timeoutMs } }), tcp);
  return { dev: r ? mergeDevice(null, r) : null, local };
}

export function occupancyOf(dev) {
  const slots = dev?.tunnelling?.slots;
  return Array.isArray(slots) && slots.length ? slots.map((s) => ({ address: s.individualAddress, free: !!(s.free && s.usable) })) : null;
}

export async function tunnelOccupancy(o) { return occupancyOf((await searchExtendedAt(o)).dev); }
