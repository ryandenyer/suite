import net from 'node:net';

export const CONNECT_ATTEMPT_TIMEOUT_MS = 1000;

export function raiseConnectAttemptTimeout() {
  if (net.getDefaultAutoSelectFamilyAttemptTimeout() < CONNECT_ATTEMPT_TIMEOUT_MS) net.setDefaultAutoSelectFamilyAttemptTimeout(CONNECT_ATTEMPT_TIMEOUT_MS);
}
