import { NextResponse } from 'next/server';
import {
  isSupportedAudioMime,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_SECONDS,
} from '@/lib/audio';
import {
  createAttemptRecording,
  deleteStaleAttemptRecordingDrafts,
} from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const problemId = Number(request.headers.get('x-problem-id'));
  const durationSeconds = Number(request.headers.get('x-recording-duration'));
  const mimeType = request.headers.get('content-type') ?? '';

  if (!Number.isInteger(problemId) || problemId <= 0) {
    return NextResponse.json({ error: 'Invalid problem id' }, { status: 400 });
  }
  if (
    !Number.isInteger(durationSeconds) ||
    durationSeconds <= 0 ||
    durationSeconds > MAX_RECORDING_SECONDS
  ) {
    return NextResponse.json({ error: 'Invalid recording duration' }, { status: 400 });
  }
  if (!isSupportedAudioMime(mimeType)) {
    return NextResponse.json({ error: 'Unsupported audio type' }, { status: 415 });
  }
  const declaredBytes = Number(request.headers.get('content-length') ?? 0);
  if (declaredBytes > MAX_RECORDING_BYTES) {
    return NextResponse.json({ error: 'Recording is too large' }, { status: 413 });
  }

  try {
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length === 0) {
      return NextResponse.json({ error: 'Recording is empty' }, { status: 400 });
    }
    if (bytes.length > MAX_RECORDING_BYTES) {
      return NextResponse.json({ error: 'Recording is too large' }, { status: 413 });
    }

    const recordingId = await createAttemptRecording({
      problemId,
      mimeType,
      durationSeconds,
      bytes,
    });
    await deleteStaleAttemptRecordingDrafts(problemId).catch(() => {});
    return NextResponse.json({ recordingId, durationSeconds });
  } catch (error) {
    console.error('uploadRecording failed', error);
    return NextResponse.json({ error: 'Could not save the recording' }, { status: 500 });
  }
}
