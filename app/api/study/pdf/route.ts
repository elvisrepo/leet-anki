import { NextResponse } from 'next/server';
import { createStudyResource } from '@/lib/study-queries';
import { deleteStudyFile, saveStudyPdf } from '@/lib/study-storage';
import { MAX_PDF_BYTES } from '@/lib/study';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  const url = new URL(request.url), title = url.searchParams.get('title')?.trim(), topic = url.searchParams.get('topic') ?? '';
  if (!title || title.length > 200 || topic.length > 100) return NextResponse.json({ error: 'Choose a title up to 200 characters and topic up to 100' }, { status: 400 });
  if (!request.body || request.headers.get('content-type')?.split(';')[0] !== 'application/pdf') return NextResponse.json({ error: 'Choose a PDF file' }, { status: 415 });
  if (Number(request.headers.get('content-length')) > MAX_PDF_BYTES) return NextResponse.json({ error: 'PDF exceeds the 100 MB limit' }, { status: 413 });
  let fileName: string | null = null;
  try { const stored = await saveStudyPdf(request.body); fileName = stored.fileName; const result = await createStudyResource({ title, topic, topicId: url.searchParams.get('topicId'), kind: 'pdf', ...stored }); return NextResponse.json(result); }
  catch (error) { await deleteStudyFile(fileName).catch(() => {}); const message = error instanceof Error ? error.message : 'Could not upload PDF'; return NextResponse.json({ error: message }, { status: message.includes('100 MB') ? 413 : message.includes('valid PDF') ? 415 : 500 }); }
}
