import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy';
import { buildHealth, databaseHealth, storageHealth, workerCheck } from '../lib/desktop-health';
import { runtimeStatus } from '../desktop/runtime-status.mjs';
const directories: string[] = [];
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });
async function fixture() { const directory = await mkdtemp(path.join(tmpdir(), 'leetanki-health-')); directories.push(directory); return directory; }

describe('desktop health checks', () => {
  it('keeps detailed health behind app access while retaining the public host marker', () => {
    vi.stubEnv('APP_PASSCODE', 'private-app');
    expect(proxy(new NextRequest('http://localhost/api/desktop/health')).status).toBe(200);
    expect(proxy(new NextRequest('http://localhost/api/desktop/diagnostics')).status).toBe(307);
  });
  it('distinguishes success, work in progress, errors, disabled workers, stale heartbeats and missing telemetry', () => {
    const now = Date.now();
    const ready = { state: 'ready', seenAt: now, lastSuccessAt: now - 1000 };
    expect(workerCheck(ready, now, now)).toMatchObject({ status: 'ok', lastSuccessAt: new Date(now - 1000).toISOString() });
    expect(workerCheck({ ...ready, state: 'working' }, now, now).status).toBe('ok');
    expect(workerCheck({ ...ready, state: 'error' }, now, now).status).toBe('error');
    expect(workerCheck({ ...ready, state: 'stopped' }, now, now).status).toBe('error');
    expect(workerCheck({ ...ready, state: 'disabled', seenAt: now - 100000 }, now, now).status).toBe('warning');
    expect(workerCheck({ ...ready, seenAt: now - 36000 }, now, now).status).toBe('error');
    expect(workerCheck(ready, now - 21000, now).status).toBe('unknown');
    expect(workerCheck(undefined, undefined, now).status).toBe('unknown');
    expect(workerCheck({ ...ready, state: 'starting' }, now, now).status).toBe('warning');
  });
  it('checks the actual filesystem and does not create unused storage folders', async () => {
    const root = await fixture(), missing = path.join(root, 'uploads', 'recordings');
    const result = await storageHealth('Recordings', missing);
    expect(result.freeBytes).toBeGreaterThanOrEqual(0); expect(result.totalBytes).toBeGreaterThan(0);
    expect(result.message).toContain('directory will be created');
    await expect(stat(missing)).rejects.toThrow();
    await writeFile(path.join(root, 'file'), 'not a directory');
    expect((await storageHealth('PDFs', path.join(root, 'file'))).status).toBe('error');
  });
  it('reports configuration failures without exposing credentials or attempting a provider request', async () => {
    vi.stubEnv('DATABASE_URL', '');
    expect((await databaseHealth()).status).toBe('error');
    const result = await databaseHealth('invalid://private-password@invalid-host');
    expect(result.status).toBe('error'); expect(JSON.stringify(result)).not.toContain('private-password');
  });
  it('compares the running build with the selected release', async () => {
    vi.stubEnv('LEETANKI_DESKTOP_BUILD', 'release-1-aaaaaaaa');
    const check = await buildHealth();
    expect(check.running).toBe('release-1-aaaaaaaa');
    expect(check.status).toBe('warning');
    vi.stubEnv('LEETANKI_DESKTOP_BUILD', '');
    expect((await buildHealth()).status).toBe('unknown');
  });
});

describe('supervisor worker telemetry', () => {
  it('keeps the app usable when telemetry cannot be initialized', async () => {
    const root = await fixture();
    const file = path.join(root, 'file'); await writeFile(file, 'not a directory');
    const warning = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const unavailable = runtimeStatus(file);
      expect(unavailable.file).toBe('');
      expect(() => unavailable.message('ai', {})).not.toThrow();
      unavailable.close();
    } finally { warning.mockRestore(); }
  });
  it('records only known states and successful checks, retains disabled status on exit, and cleans up', async () => {
    const root = await fixture(), runtime = runtimeStatus(root);
    try {
      runtime.message('ai', { type: 'worker-health', state: 'ready', success: true, secret: 'must-not-persist' });
      runtime.message('journal', { type: 'worker-health', state: 'error' });
      runtime.message('unknown', { type: 'worker-health', state: 'ready' });
      runtime.message('ai', { type: 'worker-health', state: 'made-up' });
      let data;
      for (let attempt = 0; attempt < 100; attempt++) {
        try { data = JSON.parse(await readFile(runtime.file, 'utf8')); if (data.workers.journal.state === 'error') break; } catch {}
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      expect(data.workers.ai.state).toBe('ready'); expect(data.workers.ai.lastSuccessAt).toBeGreaterThan(0);
      expect(JSON.stringify(data)).not.toContain('must-not-persist');
      runtime.message('ai', { type: 'worker-health', state: 'disabled' }); runtime.exited('ai');
      for (let attempt = 0; attempt < 100; attempt++) {
        data = JSON.parse(await readFile(runtime.file, 'utf8')); if (data.workers.ai.state === 'disabled') break;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      expect(data.workers.ai.state).toBe('disabled');
      expect((await stat(runtime.file)).mode & 0o777).toBe(0o600);
    } finally { runtime.close(); }
    await expect(stat(runtime.file)).rejects.toThrow();
  });
});
