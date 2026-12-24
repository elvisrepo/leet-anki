import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { cookie } = vi.hoisted(() => ({ cookie: { value: undefined as string | undefined } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (cookie.value === undefined ? undefined : { value: cookie.value }) }) }));
// Any database use before the access check fails the test instead of connecting.
vi.mock('../lib/db/client', () => ({ db: new Proxy({}, { get() { throw new Error('Database reached'); } }), closeDb: async () => {} }));

const app = fileURLToPath(new URL('../app', import.meta.url));
const files = readdirSync(app, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && /^\s*['"]use server['"]/.test(readFileSync(path.join(app, file), 'utf8')));
// Signing in and out must work without a session.
const PUBLIC = new Set(['login', 'logout']);

beforeEach(() => { vi.stubEnv('APP_PASSCODE', 'test-passcode'); });
afterEach(() => { vi.unstubAllEnvs(); cookie.value = undefined; });

describe('Server Action access', () => {
  it('discovers the action modules', () => { expect(files.length).toBeGreaterThanOrEqual(12); });

  it.each(files)('%s refuses every action without the passcode', async (file) => {
    const actions = Object.entries(await import(/* @vite-ignore */ pathToFileURL(path.join(app, file)).href)).filter(([name]) => !PUBLIC.has(name));
    for (const session of [undefined, 'wrong']) {
      cookie.value = session;
      for (const [name, action] of actions) {
        const message = await (action as (...args: unknown[]) => Promise<unknown>)(new FormData()).then(
          (result) => (result as { ok?: boolean; error?: string } | undefined)?.ok === false ? (result as { error: string }).error : `allowed: ${JSON.stringify(result)}`,
          (error: Error) => error.message);
        expect(message, name).toMatch(/^Sign in /);
      }
    }
  });

  it('accepts the passcode cookie, and any caller when no passcode is configured', async () => {
    const { requireAppAccess } = await import('../lib/require-app-access');
    cookie.value = 'test-passcode';
    await expect(requireAppAccess()).resolves.toBeUndefined();
    cookie.value = undefined;
    vi.stubEnv('APP_PASSCODE', '');
    await expect(requireAppAccess()).resolves.toBeUndefined();
  });
});
