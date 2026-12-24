import { NextResponse } from 'next/server';
import { sameFocusOrigin } from '@/lib/focus/http';
import { validateBlocks } from '@/lib/journal';
import { isSupportedAudioMime } from '@/lib/recording';
import { deleteRecordingFile, newRecordingFileName, saveRecordingStream } from '@/lib/recording-storage';
import { getBehavioralAttempt, getBehavioralQuestion, insertBehavioralAttempt } from '@/lib/behavioral/queries';
import { LEVELS, MAX_BEHAVIORAL_AUDIO_BYTES, MAX_BEHAVIORAL_SECONDS, type StorySnapshot } from '@/lib/behavioral/catalog';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!sameFocusOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  // Bound the multipart body even when Content-Length is missing or untrusted.
  const limit = MAX_BEHAVIORAL_AUDIO_BYTES + 11_000_000;
  if (Number(request.headers.get('content-length')) > limit) return NextResponse.json({ error: 'Recording is too large.' }, { status: 413 });
  let form: FormData;
  try {
    const reader = request.body?.getReader(); if (!reader) throw new Error('Empty upload');
    const chunks: Uint8Array<ArrayBuffer>[] = []; let size = 0;
    while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > limit) { await reader.cancel(); return NextResponse.json({ error: 'Recording is too large.' }, { status: 413 }); } chunks.push(new Uint8Array(part.value)); }
    form = await new Response(new Blob(chunks), { headers: { 'content-type': request.headers.get('content-type') || '' } }).formData();
  } catch { return NextResponse.json({ error: 'Invalid recording upload.' }, { status: 400 }); }
  let meta;
  try { meta = JSON.parse(String(form.get('metadata'))); } catch { return NextResponse.json({ error: 'Invalid attempt details.' }, { status: 400 }); }
  const file = form.get('audio');
  if (!meta || typeof meta.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(meta.id) || typeof meta.questionId !== 'string' || !LEVELS.includes(meta.targetLevel) || typeof meta.company !== 'string' || meta.company.length > 120 || !Number.isInteger(meta.durationSeconds) || meta.durationSeconds < 1 || meta.durationSeconds > MAX_BEHAVIORAL_SECONDS || !(file instanceof File) || !isSupportedAudioMime(file.type) || !file.size || file.size > MAX_BEHAVIORAL_AUDIO_BYTES) return NextResponse.json({ error: 'Invalid attempt details or unsupported audio.' }, { status: 400 });
  const question = await getBehavioralQuestion(meta.questionId);
  if (!question) return NextResponse.json({ error: 'Question not found.' }, { status: 404 });
  let storySnapshot: StorySnapshot | null = null;
  if (meta.storySnapshot != null) {
    const s = meta.storySnapshot, blocks = validateBlocks(s.blocks);
    if (!blocks.ok || typeof s.id !== 'string' || s.id.length > 80 || typeof s.title !== 'string' || s.title.length > 200 || !Array.isArray(s.tags) || s.tags.length > 30 || s.tags.some((tag: unknown) => typeof tag !== 'string' || tag.length > 50) || !(s.version === null || typeof s.version === 'string' && /^[a-f0-9]{32}$/.test(s.version))) return NextResponse.json({ error: 'Invalid story snapshot.' }, { status: 400 });
    storySnapshot = { id: s.id, title: s.title, tags: s.tags, blocks: blocks.blocks, version: s.version };
  }
  const existing = await getBehavioralAttempt(meta.id);
  if (existing) return existing.questionId === question.id ? NextResponse.json({ id: existing.id }) : NextResponse.json({ error: 'Attempt identity conflict.' }, { status: 409 });
  const fileName = newRecordingFileName(file.type);
  try {
    const byteSize = await saveRecordingStream(file.stream(), fileName, MAX_BEHAVIORAL_AUDIO_BYTES);
    const saved = await insertBehavioralAttempt({ id: meta.id, questionId: question.id, questionTitle: question.title, questionFocus: question.focus, storySnapshot, targetLevel: meta.targetLevel, company: meta.company.trim(), durationSeconds: meta.durationSeconds, fileName, mimeType: file.type, byteSize });
    if (!saved.length) await deleteRecordingFile(fileName);
    return NextResponse.json({ id: meta.id }, { status: saved.length ? 201 : 200 });
  } catch {
    // A lost DB response may have committed. Never remove a referenced recording.
    const persisted = await getBehavioralAttempt(meta.id).catch(() => undefined);
    if (persisted === null || persisted && persisted.fileName !== fileName) await deleteRecordingFile(fileName).catch(() => {});
    if (persisted?.fileName === fileName) return NextResponse.json({ id: meta.id });
    return NextResponse.json({ error: 'Could not save the attempt. Your recording is still available to retry.' }, { status: 500 });
  }
}
