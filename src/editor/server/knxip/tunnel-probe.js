import { buildDescriptionRequestNat, SERVICE, FAMILY, tunnelSlotsState } from '../../../shared/core/knxip.js';
import { askFrame } from '../../../shared/server/knxip/extended-search.js';
import { searchExtendedAt, openBoundUdp, occupancyOf } from '../../../shared/server/knxip/tunnel-occupancy.js';
import { openTcpSocket } from '../../../shared/server/knxip/tcp-socket.js';

export const PROBE_TIMING = { probeMs: 1000 };

export function createTunnelProbe({ createUdp, openTcp = openTcpSocket, timing = {} } = {}) {
  const T = { ...PROBE_TIMING, ...timing };
  return async function probe({ ip, port, protocol = null } = {}) {
    if (typeof ip !== 'string' || !ip || !Number.isInteger(port)) return { state: 'unknown', source: null };
    let { dev, local } = await searchExtendedAt({ ip, port, protocol, createUdp, openTcp, timeoutMs: T.probeMs });
    if (dev) {
      const secured = (dev.secured ?? []).some((f) => f.id === FAMILY.TUNNELLING && f.version > 0);
      return { state: tunnelSlotsState(dev.tunnelling, { secured }), source: 'searchExtended', ...(secured && { slots: occupancyOf(dev) }) };
    }
    if (protocol === 'tcp') return { state: 'unreachable', source: null };
    const openUdp = async () => { try { return await openBoundUdp(createUdp); } catch (e) { local = true; throw e; } };
    const d = await askFrame({ open: openUdp, bytes: buildDescriptionRequestNat(), wanted: SERVICE.DESCRIPTION_RESPONSE, ip, port, timeoutMs: T.probeMs });
    return d ? { state: 'unknown', source: 'description' } : { state: local ? 'unknown' : 'unreachable', source: null };
  };
}
