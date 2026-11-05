import { NextResponse } from 'next/server';
import { sameFocusOrigin } from '@/lib/focus/http';
import { PlanningConflict, PlanningError } from '@/lib/planning/model';
import { planningState } from '@/lib/planning/storage';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET() {
  try { return NextResponse.json(await planningState(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'Could not load the board. Check the local server and retry.' }, { status: 503 }); }
}
export async function POST(request: Request) {
  if (!sameFocusOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  try {
    if (Number(request.headers.get('content-length')) > 100000) return NextResponse.json({ error: 'Task update is too large.' }, { status: 413 });
    const text = await request.text(); if (text.length > 100000) return NextResponse.json({ error: 'Task update is too large.' }, { status: 413 });
    return NextResponse.json(await planningState(JSON.parse(text)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return NextResponse.json({ error: error instanceof PlanningError ? error.message : 'Could not save the board. Your draft is still available to retry.' }, { status: error instanceof PlanningConflict ? 409 : 400 }); }
}
