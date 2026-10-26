'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const PASS_COOKIE = 'leet_anki_pass';

export type LoginResult = { ok: false; error: string } | undefined;

export async function login(
  _prev: LoginResult,
  formData: FormData,
): Promise<LoginResult> {
  const passcode = process.env.APP_PASSCODE;
  if (!passcode) redirect('/');

  const input = String(formData.get('passcode') ?? '');
  if (input !== passcode) {
    return { ok: false, error: 'Wrong passcode.' };
  }

  const store = await cookies();
  store.set(PASS_COOKIE, passcode, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 60,
    path: '/',
  });
  redirect('/');
}

export async function logout(): Promise<void> {
  const store = await cookies();
  store.delete(PASS_COOKIE);
  redirect('/login');
}
