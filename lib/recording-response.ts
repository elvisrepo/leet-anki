import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { recordingExtension } from './recording';
import { openRecordingFile } from './recording-storage';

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

export async function recordingResponse(request: Request, recording: { fileName: string | null; mimeType: string; bytes?: Buffer | null }, downloadName: string, head = false): Promise<NextResponse> {
  const file = recording.fileName ? await openRecordingFile(recording.fileName) : null;
  const inlineBytes = file ? null : recording.bytes ?? null;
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
      ? { 'Content-Disposition': `attachment; filename="${downloadName}.${extension}"` }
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
