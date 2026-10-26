import { beforeEach, describe, expect, it, vi } from 'vitest';
const { cookieStore, redirect } = vi.hoisted(() => ({ cookieStore: { set: vi.fn(), delete: vi.fn() }, redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock('next/navigation', () => ({ redirect }));
import { login, logout } from '../app/auth-actions';
beforeEach(() => { vi.clearAllMocks(); });
describe('isolated navigation auth actions', () => {
  it('preserves login validation, cookie options and logout without importing application features', async () => {
    vi.stubEnv('APP_PASSCODE', 'test-passcode');
    try {
      const form = new FormData(); form.set('passcode', 'wrong');
      expect(await login(undefined, form)).toEqual({ ok: false, error: 'Wrong passcode.' }); expect(cookieStore.set).not.toHaveBeenCalled();
      form.set('passcode', 'test-passcode');
      await expect(login(undefined, form)).rejects.toThrow('redirect:/');
      expect(cookieStore.set).toHaveBeenCalledWith('leet_anki_pass', 'test-passcode', expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60*60*24*60 }));
      await expect(logout()).rejects.toThrow('redirect:/login'); expect(cookieStore.delete).toHaveBeenCalledWith('leet_anki_pass');
    } finally { vi.unstubAllEnvs(); }
  });
});
