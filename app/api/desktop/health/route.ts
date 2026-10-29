/** Identifies the local app to the desktop launcher; no user data or DB access. */
export function GET() {
  return Response.json({ app: 'leetanki-desktop-host' }, { headers: { 'Cache-Control': 'no-store' } });
}
