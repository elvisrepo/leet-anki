import { cookies } from 'next/headers';
import { hasAppAccess } from './app-access';

/**
 * First statement of every Server Action. Actions accept a POST on any page that
 * bundles them, including /login, so the proxy alone cannot protect them.
 */
export async function requireAppAccess(): Promise<void> {
  if (!process.env.APP_PASSCODE) return;
  if (!hasAppAccess({ cookies: await cookies() })) throw new Error('Sign in to the workspace first.');
}
