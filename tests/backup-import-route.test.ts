import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { config, proxy } from '../proxy';
import { POST } from '../app/api/import/route';
import { applyImportPayload } from '../lib/queries';
import { stageBackupArchive } from '../lib/backup-archive-storage';
import type { ExportPayload } from '../lib/backup';

vi.mock('../lib/queries', () => ({ applyImportPayload: vi.fn(async () => ({ progress: 0, attempts: 0, skippedSlugs: [] })) }));
vi.mock('../lib/backup-archive-storage', () => ({ stageBackupArchive: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

function request(body = '{}', headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/import', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
}
const payload: ExportPayload = { version: 1, exportedAt: '2026-10-24T00:00:00Z', settings: { timezone: 'UTC', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' }, progress: [], attempts: [] };

describe('streaming backup restore endpoint', () => {
  it('bypasses body buffering for import while preserving the proxy on other application routes', () => {
    for (const url of ['/api/import', '/api/import?format=zip', '/api/import/']) expect(doesProxyMatch({ config, nextConfig: {}, url })).toBe(false);
    for (const url of ['/settings', '/api/export', '/api/important']) expect(doesProxyMatch({ config, nextConfig: {}, url })).toBe(true);
  });

  it('rejects unauthorized uploads before reading/staging and keeps the existing proxy protection', async () => {
    vi.stubEnv('APP_PASSCODE', 'test-passcode');
    expect((await POST(request())).status).toBe(401);
    expect((await POST(request('{}', { cookie: 'leet_anki_pass=wrong' }))).status).toBe(401);
    expect(stageBackupArchive).not.toHaveBeenCalled();
    expect(applyImportPayload).not.toHaveBeenCalled();
    expect(proxy(new NextRequest('http://localhost/settings')).status).toBe(307);
  });

  it('accepts an older JSON backup with the existing passcode cookie', async () => {
    vi.stubEnv('APP_PASSCODE', 'test-passcode');
    const response = await POST(request(JSON.stringify(payload), { cookie: 'leet_anki_pass=test-passcode' }));
    expect(response.status).toBe(200);
    expect(applyImportPayload).toHaveBeenCalledWith(payload, undefined);
  });

  it('accepts an archive larger than the old limit and always closes its staging area', async () => {
    vi.stubEnv('APP_PASSCODE', '');
    const close = vi.fn(async () => {});
    const sources = new Map();
    vi.mocked(stageBackupArchive).mockResolvedValue({ payload, sources, close });
    const response = await POST(request('zip-placeholder', { 'content-type': 'application/zip', 'content-length': '600000000' }));
    expect(response.status).toBe(200);
    expect(applyImportPayload).toHaveBeenCalledWith(payload, sources);
    expect(close).toHaveBeenCalledOnce();
  });

  it('rejects an over-limit archive or JSON before applying data', async () => {
    vi.stubEnv('APP_PASSCODE', '');
    expect((await POST(request('{}', { 'content-length': '500000001' }))).status).toBe(413);
    expect((await POST(request('{}', { 'content-type': 'application/zip', 'content-length': '10000000001' }))).status).toBe(413);
    expect(applyImportPayload).not.toHaveBeenCalled();
  });
});
