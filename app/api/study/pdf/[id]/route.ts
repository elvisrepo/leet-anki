import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { getStudyResource } from '@/lib/study-queries';
import { openStudyPdf } from '@/lib/study-storage';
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


async function serve(request: Request, id: string, head: boolean) {
  const resource = await getStudyResource(id);
  const file = resource?.fileName ? await openStudyPdf(resource.fileName) : null;
  if (!file) return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
  const headers = new Headers({ 'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `inline; filename="study-${id}.pdf"` });
  const rangeHeader = request.headers.get('range');
  const range = rangeHeader ? rangeResponse(file.size, rangeHeader) : null;
  if (rangeHeader && !range) { headers.set('Content-Range', `bytes */${file.size}`); return new NextResponse(null, { status: 416, headers }); }
  headers.set('Content-Length', String(range ? range.end - range.start + 1 : file.size));
  if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${file.size}`);
  return new NextResponse(head ? null : Readable.toWeb(createReadStream(file.path, range ?? undefined)) as ReadableStream, { status: range ? 206 : 200, headers });
}
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { return serve(request, (await params).id, false); }
export async function HEAD(request: Request, { params }: { params: Promise<{ id: string }> }) { return serve(request, (await params).id, true); }
