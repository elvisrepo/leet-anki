import { NextResponse } from 'next/server';
import { deleteRecordingFile } from '@/lib/recording-storage';
import { recordingResponse } from '@/lib/recording-response';
import { deleteAttemptRecordingDraft, getAttemptRecording } from '@/lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
async function serve(request: Request, idParam: string, head: boolean) {
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const recording = await getAttemptRecording(id);
  if (!recording) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return recordingResponse(request, recording, `attempt-replay-${id}`, head);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;
  return serve(request, id, false);
}

export async function HEAD(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;
  return serve(request, id, true);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;
  const recordingId = Number(id);
  if (!Number.isInteger(recordingId) || recordingId <= 0) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const deleted = await deleteAttemptRecordingDraft(recordingId);
  if (!deleted) {
    return NextResponse.json({ error: 'Not found or already attached' }, { status: 404 });
  }
  if (deleted.fileName) {
    await deleteRecordingFile(deleted.fileName).catch((error) => {
      console.error('Could not remove recording file', error);
    });
  }
  return NextResponse.json({ ok: true });
}
