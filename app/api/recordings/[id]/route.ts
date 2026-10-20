import { NextResponse } from 'next/server';
import { recordingExtension } from '@/lib/audio';
import { deleteAttemptRecordingDraft, getAttemptRecording } from '@/lib/queries';

export const dynamic = 'force-dynamic';

function rangeResponse(
  bytes: Buffer,
  rangeHeader: string,
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return null;
  const [, startRaw, endRaw] = match;
  if (!startRaw && !endRaw) return null;

  const size = bytes.length;
  let start: number;
  let end: number;
  if (!startRaw) {
    const suffix = Number(endRaw);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startRaw);
    end = endRaw ? Number(endRaw) : size - 1;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) return null;
    end = Math.min(end, size - 1);
  }
  if (start < 0 || start >= size || start > end) return null;
  return { start, end };
}

async function serve(request: Request, idParam: string): Promise<NextResponse> {
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const recording = await getAttemptRecording(id);
  if (!recording) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const bytes = Buffer.from(recording.bytes);
  const extension = recordingExtension(recording.mimeType);
  const download = new URL(request.url).searchParams.get('download') === '1';
  const headers = new Headers({
    'Content-Type': recording.mimeType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    ...(download
      ? { 'Content-Disposition': `attachment; filename="attempt-audio-${id}.${extension}"` }
      : {}),
  });

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const range = rangeResponse(bytes, rangeHeader);
    if (!range) {
      headers.set('Content-Range', `bytes */${bytes.length}`);
      return new NextResponse(null, { status: 416, headers });
    }
    const chunk = bytes.subarray(range.start, range.end + 1);
    headers.set('Content-Range', `bytes ${range.start}-${range.end}/${bytes.length}`);
    headers.set('Content-Length', String(chunk.length));
    return new NextResponse(new Uint8Array(chunk), { status: 206, headers });
  }

  headers.set('Content-Length', String(bytes.length));
  return new NextResponse(new Uint8Array(bytes), { headers });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;
  return serve(request, id);
}

export async function HEAD(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;
  const response = await serve(request, id);
  return new NextResponse(null, { status: response.status, headers: response.headers });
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
  return NextResponse.json({ ok: true });
}
