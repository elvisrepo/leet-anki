import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { backupPath } from '@/lib/db-backup';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
): Promise<NextResponse> {
  const { name } = await params;
  const path = backupPath(name);
  if (!path) return NextResponse.json({ error: 'not found' }, { status: 404 });

  try {
    await access(path);
  } catch {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  const stream = Readable.toWeb(createReadStream(path)) as unknown as ReadableStream;
  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}
