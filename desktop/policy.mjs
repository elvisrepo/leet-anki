export const TOP_BAR = 44;
export const BROWSER_BAR = 118;
export const MAX_TABS = 32;
export const DEFAULT_BROWSER_URL = 'https://www.google.com/';
export const DIVIDER_WIDTH = 10;

export function workspacePresentationPath(pathname) {
  return typeof pathname === 'string' && /^(?:\/study\/[^/]+|\/problems\/[^/]+\/solve)$/.test(pathname);
}

export function webUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) return null;
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function addressUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 8192) return null;
  const text = value.trim();
  // Explicit schemes stay explicit: reject executable URLs and credentials.
  if (/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[\w.-]+:\d+(?:\/|$)/.test(text)) return webUrl(text);
  if (/\s/.test(text)) return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
  const candidate = webUrl(`https://${text}`);
  if (!candidate) return null;
  const host = new URL(candidate).hostname;
  if (host === 'localhost' || host.includes('.') || host.startsWith('[')) return candidate;
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

export function localAppUrl(value = 'http://localhost:3000') {
  const safe = webUrl(value);
  if (!safe) throw new Error('Desktop app URL must be an HTTP(S) loopback URL.');
  const url = new URL(safe);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Desktop app URL must point to the root of a local server.');
  }
  return url.origin;
}

export function workspaceLayout(width, height, visible, ratio = 0.42, findOpen = false, workspaceOnly = false, appFindOpen = false) {
  const w = Math.max(0, Math.floor(width)), h = Math.max(0, Math.floor(height));
  const share = Number.isFinite(ratio) ? Math.max(0.25, Math.min(0.65, ratio)) : 0.42;
  const browserWidth = visible ? Math.min(Math.max(320, Math.round(w * share)), Math.max(0, w - 360)) : 0;
  const split = w - browserWidth;
  const bar = BROWSER_BAR + (findOpen ? 40 : 0);
  const top = workspaceOnly ? 0 : TOP_BAR;
  const appTop = top + (appFindOpen ? 40 : 0);
  return {
    app: { x: 0, y: appTop, width: split, height: Math.max(0, h - appTop) },
    browser: { x: split + DIVIDER_WIDTH, y: top + bar, width: Math.max(0, browserWidth - DIVIDER_WIDTH), height: Math.max(0, h - top - bar) },
    split, browserWidth,
  };
}

/** Diagnostic metadata only: never include queries, headers, cookies or bodies. */
export function networkFailure(details) {
  if (!['mainFrame', 'subFrame', 'xhr', 'webSocket'].includes(details.resourceType)) return null;
  const error = typeof details.error === 'string' && details.error !== 'net::OK' ? details.error : null;
  if (!error && !(details.statusCode >= 400)) return null;
  const safe = webUrl(details.url);
  if (!safe) return null;
  const url = new URL(safe);
  const pathname = url.pathname.split('/').map((part) => part.length > 50 || /^[\da-f]{8}-[\da-f-]{27,}$/i.test(part) ? '[id]' : part).join('/').slice(0, 180);
  return { host: url.hostname, path: pathname, result: error || `HTTP ${details.statusCode}` };
}

/** Screen sharing is available only to the local app's top-level view. */
export function canCaptureDisplay({ appOrigin, requestingUrl, sameSession, sameContents, isMainFrame }) {
  const safe = webUrl(requestingUrl);
  return sameSession === true && sameContents === true && isMainFrame === true
    && safe !== null && new URL(safe).origin === appOrigin;
}
