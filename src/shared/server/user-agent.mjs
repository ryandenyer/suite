
export const SUITE_USER_AGENT = 'OpenKNX-Suite';

export function suiteUserAgent(version) {
  const v = String(version ?? '').replace(/[^0-9A-Za-z.+_-]/g, '');
  return v ? `${SUITE_USER_AGENT}/${v}` : SUITE_USER_AGENT;
}

export const KNX_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
