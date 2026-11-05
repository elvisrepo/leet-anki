import { sameFocusOrigin } from '@/lib/focus/http';
import { FocusError } from '@/lib/focus/model';
import { NextResponse } from 'next/server';
import { focusState, FocusConflict } from '@/lib/focus/storage';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return NextResponse.json(await focusState(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'Could not load Focus. Check the local server and retry.' }, { status: 503 }); }
}
export async function POST(request: Request) {
  if (!sameFocusOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  try {
    const text = await request.text();
    if (text.length > 30000) return NextResponse.json({ error: 'Focus update is too large.' }, { status: 413 });
    return NextResponse.json(await focusState(JSON.parse(text)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof FocusConflict) return NextResponse.json({ error: error.message }, { status: 409 });
    return NextResponse.json({ error: error instanceof FocusError ? error.message : 'Check the session details and try again.' }, { status: 400 });
  }
}
