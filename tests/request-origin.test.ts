import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('../lib/db/client', () => ({ db: new Proxy({}, { get() { throw new Error('Database reached'); } }), closeDb: async () => {} }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { proxy } from '../proxy';
import { POST as restore } from '../app/api/import/route';
import { POST as importAnki } from '../app/api/recall/package/route';
import { POST as uploadAnswer } from '../app/api/behavioral/attempts/route';

beforeEach(() => { vi.stubEnv('APP_PASSCODE', ''); vi.stubEnv('APP_ALLOWED_HOSTS', ''); });
afterEach(() => vi.unstubAllEnvs());
const visit = (host: string) => proxy(new NextRequest('http://localhost:3210/api/export', { headers: { host } })).status;

describe('host names', () => {
  it('serves local names and IP addresses', () => {
    for (const host of ['localhost', 'localhost:3210', 'LOCALHOST:3000', 'localhost.:3000', 'app.localhost', '127.0.0.1:3210', '[::1]:3210', '192.168.1.45:3000']) expect(visit(host), host).toBe(200);
  });
  it('refuses names another website could point at this computer', () => {
    for (const host of ['evil.example', 'evil.example:3210', 'localhost.evil.example', 'notlocalhost', '127.0.0.1.evil.example', 'bad host', '']) expect(visit(host), host).toBe(403);
  });
  it('accepts configured names, and any name once a passcode protects the app', () => {
    vi.stubEnv('APP_ALLOWED_HOSTS', 'my-pc.local, Study.home');
    expect(visit('my-pc.local:3000')).toBe(200); expect(visit('study.home')).toBe(200); expect(visit('other.home')).toBe(403);
    vi.stubEnv('APP_PASSCODE', 'secret');
    expect(visit('leetanki.example')).toBe(307);
  });
  it('protects the restore endpoint that the proxy skips, even when origin and host agree', async () => {
    const response = await restore(new NextRequest('http://evil.example/api/import', { method: 'POST', headers: { host: 'evil.example', origin: 'http://evil.example' }, body: '{}' }));
    expect(response.status).toBe(403);
  });
});

describe('cross-site uploads', () => {
  const uploads = { importAnki, uploadAnswer };
  it.each(Object.entries(uploads))('%s only accepts requests from the app', async (_name, post) => {
    const send = (origin?: string) => post(new Request('http://localhost:3210/upload', { method: 'POST', headers: origin ? { origin } : {}, body: new FormData() }));
    for (const origin of ['https://evil.example', 'http://localhost:3000', 'null', undefined]) expect((await send(origin)).status, String(origin)).toBe(403);
    expect((await send('http://localhost:3210')).status).toBe(400); // reaches validation
  });
});
