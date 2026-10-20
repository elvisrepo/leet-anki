import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { recordingExtension } from '@/lib/recording';
import {
  deleteRecordingFile,
  openRecordingFile,
} from '@/lib/recording-storage';
import { deleteAttemptRecordingDraft, getAttemptRecording } from '@/lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Range = { start: number; end: number };

function rangeResponse(size: number, rangeHeader: string): Range | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return null;
  const [, startRaw, endRaw] = match;
  if (!startRaw && !endRaw) return null;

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

async function serve(request: Request, idParam: string, head: boolean): Promise<NextResponse> {
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const recording = await getAttemptRecording(id);
  if (!recording) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const file = recording.fileName ? await openRecordingFile(recording.fileName) : null;
  const inlineBytes = file ? null : recording.bytes;
  const size = file?.size ?? inlineBytes?.length ?? 0;
  if (!file && !inlineBytes) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const extension = recordingExtension(recording.mimeType);
  const download = new URL(request.url).searchParams.get('download') === '1';
  const headers = new Headers({
    'Content-Type': recording.mimeType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    ...(download
      ? { 'Content-Disposition': `attachment; filename="attempt-replay-${id}.${extension}"` }
      : {}),
  });

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const range = rangeResponse(size, rangeHeader);
    if (!range) {
      headers.set('Content-Range', `bytes */${size}`);
      return new NextResponse(null, { status: 416, headers });
    }
    const length = range.end - range.start + 1;
    headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    headers.set('Content-Length', String(length));
    if (head) {
      return new NextResponse(null, { status: 206, headers });
    }
    if (file) {
      const stream = createReadStream(file.path, { start: range.start, end: range.end });
      return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers,
      });
    }
    return new NextResponse(new Uint8Array(inlineBytes!.subarray(range.start, range.end + 1)), {
      status: 206,
      headers,
    });
  }

  headers.set('Content-Length', String(size));
  if (head) {
    return new NextResponse(null, { headers });
  }
  if (file) {
    const stream = createReadStream(file.path);
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, { headers });
  }
  return new NextResponse(new Blob([new Uint8Array(inlineBytes!)]), { headers });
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
