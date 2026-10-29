/** Identifies the local app to the desktop launcher; no user data or DB access. */
export function GET() {
  return Response.json({ app: 'leetanki-desktop-host', mode: process.env.NODE_ENV,
    build: process.env.LEETANKI_DESKTOP_BUILD ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
