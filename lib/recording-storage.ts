import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { recordingExtension } from './recording';

const SAFE_FILE_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webm|ogg|ogv|m4a|mp4|mp3|wav|mkv|bin)$/i;

export class InvalidRecordingFileNameError extends Error {
  constructor() {
    super('Invalid recording file name');
    this.name = 'InvalidRecordingFileNameError';
  }
}

export class RecordingTooLargeError extends Error {
  constructor() {
    super('Recording exceeds the maximum size');
    this.name = 'RecordingTooLargeError';
  }
}

export class EmptyRecordingError extends Error {
  constructor() {
    super('Recording is empty');
    this.name = 'EmptyRecordingError';
  }
}

export function recordingDirectory(): string {
  const configured = process.env.ATTEMPT_RECORDING_DIR?.trim();
  return configured ? resolve(configured) : resolve(process.cwd(), 'media', 'attempt-recordings');
}

export function newRecordingFileName(mimeType: string): string {
  return `${randomUUID()}.${recordingExtension(mimeType)}`;
}

export function recordingFilePath(fileName: string): string | null {
  if (!SAFE_FILE_NAME.test(fileName)) return null;
  return resolve(recordingDirectory(), fileName);
}

export async function saveRecordingStream(
  input: ReadableStream<Uint8Array>,
  fileName: string,
  maxBytes: number,
): Promise<number> {
  const destination = recordingFilePath(fileName);
  if (!destination) throw new InvalidRecordingFileNameError();

  await mkdir(recordingDirectory(), { recursive: true });
  const temporary = `${destination}.part-${randomUUID()}`;
  let bytes = 0;

  const limit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        callback(new RecordingTooLargeError());
        return;
      }
      callback(null, chunk);
    },
  });

  try {
    const source = Readable.fromWeb(
      input as unknown as import('node:stream/web').ReadableStream<Uint8Array>,
    );
    await pipeline(source, limit, createWriteStream(temporary, { flags: 'wx' }));
    if (bytes === 0) throw new EmptyRecordingError();
    await rename(temporary, destination);
    return bytes;
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

export async function openRecordingFile(
  fileName: string,
): Promise<{ path: string; size: number } | null> {
  const path = recordingFilePath(fileName);
  if (!path) return null;
  try {
    const file = await stat(path);
    return file.isFile() ? { path, size: file.size } : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export async function deleteRecordingFile(fileName: string): Promise<void> {
  const path = recordingFilePath(fileName);
  if (!path) return;
  try {
    await unlink(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

export async function deleteRecordingFiles(
  fileNames: readonly (string | null | undefined)[],
): Promise<void> {
  const unique = [...new Set(fileNames.filter((name): name is string => Boolean(name)))];
  await Promise.all(unique.map((name) => deleteRecordingFile(name)));
}
