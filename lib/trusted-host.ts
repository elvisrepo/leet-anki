/**
 * Without a passcode, only addresses a public website cannot impersonate are served.
 * DNS rebinding points an attacker's own domain at this computer, so the Host header
 * then carries that domain. IP addresses cannot be rebound, and a passcode cookie is
 * never sent to another domain.
 */
export function hasTrustedHost(request: { headers: Headers; url: string }): boolean {
  if (process.env.APP_PASSCODE) return true;
  let host: string;
  try { host = new URL(`http://${request.headers.get('host') ?? new URL(request.url).host}`).hostname.replace(/\.$/, ''); }
  catch { return false; }
  if (host === 'localhost' || host.endsWith('.localhost') || host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
  return (process.env.APP_ALLOWED_HOSTS ?? '').split(',').some((allowed) => allowed.trim().toLowerCase() === host);
}
export const UNTRUSTED_HOST = 'LeetAnki does not recognize this address. Open it through localhost, or add the host name to APP_ALLOWED_HOSTS in .env and restart.';
