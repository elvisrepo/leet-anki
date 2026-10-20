import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  EmptyRecordingError,
  RecordingTooLargeError,
  deleteRecordingFile,
  deleteRecordingFiles,
  newRecordingFileName,
  openRecordingFile,
  recordingFilePath,
  saveRecordingStream,
} from '../lib/recording-storage';

function streamOf(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

describe('recording storage', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'leet-anki-recordings-'));
    process.env.ATTEMPT_RECORDING_DIR = directory;
  });

  afterEach(async () => {
    delete process.env.ATTEMPT_RECORDING_DIR;
    await rm(directory, { recursive: true, force: true });
  });

  it('streams a file to disk and deletes it', async () => {
    const fileName = newRecordingFileName('video/webm;codecs=vp9,opus');
    expect(recordingFilePath(fileName)).toBe(join(directory, fileName));

    const size = await saveRecordingStream(streamOf('hello replay'), fileName, 100);
    expect(size).toBe(12);

    const file = await openRecordingFile(fileName);
    expect(file?.size).toBe(12);
    expect(await readFile(file!.path, 'utf8')).toBe('hello replay');

    await deleteRecordingFile(fileName);
    expect(await openRecordingFile(fileName)).toBeNull();
  });

  it('rejects oversized and empty streams without leaving a partial file', async () => {
    const oversized = newRecordingFileName('video/webm');
    await expect(saveRecordingStream(streamOf('too large'), oversized, 4)).rejects.toBeInstanceOf(
      RecordingTooLargeError,
    );
    expect(await openRecordingFile(oversized)).toBeNull();

    const empty = newRecordingFileName('video/webm');
    await expect(saveRecordingStream(streamOf(''), empty, 100)).rejects.toBeInstanceOf(
      EmptyRecordingError,
    );
    expect(await openRecordingFile(empty)).toBeNull();
  });

  it('rejects unsafe names and ignores missing files', async () => {
    expect(recordingFilePath('../recording.webm')).toBeNull();
    expect(recordingFilePath('not-a-uuid.webm')).toBeNull();
    expect(await openRecordingFile('../recording.webm')).toBeNull();
    await expect(deleteRecordingFiles([null, undefined, 'missing.webm'])).resolves.toBeUndefined();
  });
});
