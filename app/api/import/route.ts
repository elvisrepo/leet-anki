import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { parseAndValidate } from '@/lib/backup';
import { applyImportPayload } from '@/lib/queries';
export const runtime = 'nodejs';
const MAX_BACKUP_BYTES = 500_000_000;
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length')) > MAX_BACKUP_BYTES) return NextResponse.json({ ok: false, errors: ['Backup exceeds the 500 MB import limit.'] }, { status: 413 });
  try {
    if (!request.body) return NextResponse.json({ ok: false, errors: ['Choose a JSON backup.'] }, { status: 400 });
    const reader = request.body.getReader(), chunks: Uint8Array[] = []; let bytes = 0;
    while (true) { const next = await reader.read(); if (next.done) break; bytes += next.value.byteLength; if (bytes > MAX_BACKUP_BYTES) { await reader.cancel(); return NextResponse.json({ ok: false, errors: ['Backup exceeds the 500 MB import limit.'] }, { status: 413 }); } chunks.push(next.value); }
    const parsed = parseAndValidate(Buffer.concat(chunks).toString('utf8'));
    if (!parsed.ok) return NextResponse.json({ ok: false, errors: parsed.errors }, { status: 400 });
    const result = await applyImportPayload(parsed.payload); revalidatePath('/', 'layout');
    return NextResponse.json({ ok: true, ...result });
  } catch (error) { console.error('Backup restore failed', error); return NextResponse.json({ ok: false, errors: ['Import failed. Existing PDF files were retained if the database transaction failed.'] }, { status: 500 }); }
}
