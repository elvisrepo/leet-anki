import { NextResponse } from 'next/server';
import { recordingResponse } from '@/lib/recording-response';
import { getBehavioralAttempt } from '@/lib/behavioral/queries';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
async function serve(request: Request, id: string, head: boolean) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const recording = await getBehavioralAttempt(id);
  if (!recording) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return recordingResponse(request, recording, `behavioral-answer-${id}`, head);
}
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { return serve(request, (await params).id, false); }
export async function HEAD(request: Request, { params }: { params: Promise<{ id: string }> }) { return serve(request, (await params).id, true); }
