import type { NextRequest } from 'next/server';

/** The proxy and streaming endpoints share the same optional app passcode. */
export function hasAppAccess(request: Pick<NextRequest, 'cookies'>): boolean {
  const passcode = process.env.APP_PASSCODE;
  return !passcode || request.cookies.get('leet_anki_pass')?.value === passcode;
}
