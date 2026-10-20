import { NextResponse } from 'next/server';
import {
  EmptyRecordingError,
  RecordingTooLargeError,
  deleteRecordingFile,
  deleteRecordingFiles,
  newRecordingFileName,
  saveRecordingStream,
} from '@/lib/recording-storage';
import {
  createStoredAttemptRecording,
  deleteStaleAttemptRecordingDrafts,
} from '@/lib/queries';
import {
  isSupportedVideoMime,
  MAX_RECORDING_SECONDS,
  MAX_VIDEO_BYTES,
} from '@/lib/recording';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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
  if (!isSupportedVideoMime(mimeType)) {
    return NextResponse.json({ error: 'Unsupported video type' }, { status: 415 });
  }
  const declaredBytes = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declaredBytes) && declaredBytes > MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: 'Recording is too large' }, { status: 413 });
  }
  if (!request.body) {
    return NextResponse.json({ error: 'Recording is empty' }, { status: 400 });
  }

  const fileName = newRecordingFileName(mimeType);
  let byteSize: number;
  try {
    byteSize = await saveRecordingStream(request.body, fileName, MAX_VIDEO_BYTES);
  } catch (error) {
    if (error instanceof RecordingTooLargeError) {
      return NextResponse.json({ error: 'Recording is too large' }, { status: 413 });
    }
    if (error instanceof EmptyRecordingError) {
      return NextResponse.json({ error: 'Recording is empty' }, { status: 400 });
    }
    console.error('saveRecordingStream failed', error);
    return NextResponse.json({ error: 'Could not save the recording' }, { status: 500 });
  }

  try {
    const recordingId = await createStoredAttemptRecording({
      problemId,
      mimeType,
      durationSeconds,
      fileName,
      byteSize,
    });
    const stale = await deleteStaleAttemptRecordingDrafts(problemId).catch(() => null);
    if (stale) {
      await deleteRecordingFiles(stale.fileNames).catch((error) => {
        console.error('Could not remove stale recording files', error);
      });
    }
    return NextResponse.json({ recordingId, durationSeconds, byteSize });
  } catch (error) {
    await deleteRecordingFile(fileName).catch(() => {});
    console.error('uploadRecording failed', error);
    return NextResponse.json({ error: 'Could not save the recording' }, { status: 500 });
  }
}
