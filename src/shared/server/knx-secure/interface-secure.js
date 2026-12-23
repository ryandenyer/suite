import { openSecureSocket } from './ip-secure-tunnel.js';
import { tryAccesses } from './secure-attempts.js';

export function createInterfaceSecure({ access, timing = {}, open = openSecureSocket } = {}) {
  return (endpoint) => ({
    known: endpoint.securedMgmt === true,
    open: async ({ signal = null } = {}) => {
      const first = (await access?.({ key: endpoint.key, serial: endpoint.serial ?? null, hostIa: endpoint.hostIa ?? null, purpose: 'management' })) ?? null;
      if (!first) throw Object.assign(new Error('secureNoAccess'), { code: 'secureNoAccess' });
      return tryAccesses(first, async (a) => {
        const socket = await open({ ip: endpoint.ip, port: endpoint.port, user: a.user, password: a.password, authCode: a.authCode, timing });
        if (a.confirm) setImmediate(() => { try { a.confirm({ tunnelIa: null }); } catch { } });
        return socket;
      }, { stopped: () => (signal?.aborted ? Object.assign(new Error('Abgebrochen'), { name: 'AbortError' }) : null) });
    },
  });
}
