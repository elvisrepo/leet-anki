import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '../app/api/desktop/health/route';
import { proxy } from '../proxy';

afterEach(() => vi.unstubAllEnvs());
describe('desktop host identification', () => {
  it('returns only a constant identifier and keeps private routes gated', async () => {
    vi.stubEnv('APP_PASSCODE', 'private-app');
    expect(proxy(new NextRequest('http://localhost/api/desktop/health')).status).toBe(200);
    const response = GET();
    expect(await response.json()).toEqual({ app: 'leetanki-desktop-host', mode: process.env.NODE_ENV, build: null });
    expect(response.headers.get('cache-control')).toBe('no-store');
    for (const path of ['/notes', '/settings', '/api/export', '/api/desktop/health/private']) expect(proxy(new NextRequest(`http://localhost${path}`)).status).toBe(307);
  });
});
