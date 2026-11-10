import { describe, expect, it } from 'vitest';
import { webUrl, addressUrl, localAppUrl, workspaceLayout, networkFailure, DEFAULT_BROWSER_URL, canCaptureDisplay, workspacePresentationPath } from '../desktop/policy.mjs';

describe('desktop browser boundaries', () => {
  it('limits workspace presentation to study and coding workspaces', () => {
    for (const pathname of ['/study/topic-1', '/problems/combinations/solve']) expect(workspacePresentationPath(pathname)).toBe(true);
    for (const pathname of ['/study', '/problems/combinations', '/problems/combinations/solve/other', '/notes', '/settings']) expect(workspacePresentationPath(pathname)).toBe(false);
  });
  it('accepts web addresses and rejects executable schemes or embedded credentials', () => {
    expect(DEFAULT_BROWSER_URL).toBe('https://www.google.com/');
    expect(addressUrl('google')).toBe('https://www.google.com/search?q=google');
    expect(addressUrl('what is base62')).toBe('https://www.google.com/search?q=what%20is%20base62');
    expect(addressUrl('www.google.com')).toBe('https://www.google.com/');
    expect(addressUrl('chatgpt.com')).toBe('https://chatgpt.com/');
    expect(addressUrl('http://localhost:3000/notes')).toBe('http://localhost:3000/notes');
    expect(addressUrl('localhost:3000')).toBe('https://localhost:3000/');
    for (const url of ['javascript:alert(1)', 'data:text/html,hello', 'file:///etc/passwd', 'chrome://settings', 'https://user:password@example.com', '', 'x'.repeat(9000)]) {
      expect(webUrl(url)).toBeNull(); expect(addressUrl(url)).toBeNull();
    }
  });
  it('reclaims the shell toolbar in workspace-only mode while keeping browser controls', () => {
    const compact = workspaceLayout(1440, 900, true, 0.42, false, true);
    expect(compact.app.y).toBe(0); expect(compact.app.height).toBe(900);
    expect(compact.browser.y).toBe(118); expect(compact.browser.height).toBe(782);
  });
  it('only treats a loopback root as the trusted app', () => {
    expect(localAppUrl()).toBe('http://localhost:3000');
    expect(localAppUrl('http://127.0.0.1:3001')).toBe('http://127.0.0.1:3001');
    expect(localAppUrl('http://[::1]:3000')).toBe('http://[::1]:3000');
    for (const url of ['https://example.com', 'http://localhost.evil.com:3000', 'http://127.0.0.2:3000', 'http://localhost:3000/notes', 'http://localhost:3000?token=secret', 'file:///tmp/app']) expect(() => localAppUrl(url)).toThrow();
  });
  it('expands the app when the browser is hidden and bounds the split without negative dimensions', () => {
    const shown = workspaceLayout(1440, 900, true, 0.42), hidden = workspaceLayout(1440, 900, false);
    expect(hidden.app.width).toBe(1440); expect(shown.app.width).toBeLessThan(hidden.app.width);
    expect(shown.browser.height).toBe(738); expect(shown.browser.y).toBe(162); expect(shown.app.y).toBe(44);
    expect(workspaceLayout(1440, 900, true, 99)).toEqual(workspaceLayout(1440, 900, true, 0.65));
    for (const rect of Object.values(workspaceLayout(200, 90, true)).filter((value) => typeof value === 'object')) { expect(rect.width).toBeGreaterThanOrEqual(0); expect(rect.height).toBeGreaterThanOrEqual(0); }
  });
});

describe('browser network diagnostics', () => {
  it('keeps only failed API/frame requests and strips credentials, queries and long identifiers', () => {
    expect(networkFailure({ url: 'https://chatgpt.com/backend-anon/conversation?token=secret', resourceType: 'xhr', statusCode: 403, requestHeaders: { Authorization: 'secret' } })).toEqual({ host: 'chatgpt.com', path: '/backend-anon/conversation', result: 'HTTP 403' });
    expect(networkFailure({ url: 'https://chatgpt.com/' + 'a'.repeat(80), resourceType: 'xhr', error: 'net::ERR_CONNECTION_RESET' })).toEqual({ host: 'chatgpt.com', path: '/[id]', result: 'net::ERR_CONNECTION_RESET' });
    expect(networkFailure({ url: 'https://chatgpt.com/', resourceType: 'xhr', statusCode: 200 })).toBeNull();
    expect(networkFailure({ url: 'https://chatgpt.com/', resourceType: 'xhr', statusCode: 200, error: 'net::OK' })).toBeNull();
    expect(networkFailure({ url: 'https://chatgpt.com/', resourceType: 'xhr', statusCode: 403, error: 'net::OK' })?.result).toBe('HTTP 403');
    expect(networkFailure({ url: 'https://chatgpt.com/favicon.ico', resourceType: 'image', statusCode: 404 })).toBeNull();
    expect(networkFailure({ url: 'https://user:secret@chatgpt.com/', resourceType: 'xhr', statusCode: 403 })).toBeNull();
  });
});

describe('Electron display-capture permission', () => {
  const app = { appOrigin: 'http://localhost:3000', requestingUrl: 'http://localhost:3000/problems/two-sum/solve', sameSession: true, sameContents: true, isMainFrame: true };
  it('permits the local app main frame but denies external tabs, iframes and other sessions', () => {
    expect(canCaptureDisplay(app)).toBe(true);
    expect(canCaptureDisplay({ ...app, sameContents: false })).toBe(false);
    expect(canCaptureDisplay({ ...app, sameSession: false })).toBe(false);
    expect(canCaptureDisplay({ ...app, isMainFrame: false })).toBe(false);
    expect(canCaptureDisplay({ ...app, requestingUrl: 'https://chatgpt.com/' })).toBe(false);
    expect(canCaptureDisplay({ ...app, requestingUrl: 'http://localhost:3001/' })).toBe(false);
    expect(canCaptureDisplay({ ...app, requestingUrl: 'file:///tmp/index.html' })).toBe(false);
  });
});
