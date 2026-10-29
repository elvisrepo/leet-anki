import { desktopHealth } from '@/lib/desktop-health';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
/** Protected by the normal app-access proxy; this is not the public host marker. */
export async function GET() {
  return Response.json(await desktopHealth(), { headers: { 'Cache-Control': 'no-store' } });
}
