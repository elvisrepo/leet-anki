import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, unlink, stat, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MAX_PDF_BYTES } from './study';
export function studyDirectory() { return resolve(process.env.STUDY_PDF_DIR?.trim() || resolve(process.cwd(), 'media/study')); }
export function studyFilePath(name: string) { if (!/^[a-f0-9-]{36}\.pdf$/i.test(name)) throw new Error('Invalid PDF file name'); return resolve(studyDirectory(), name); }
export async function deleteStudyFile(name: string | null) { if (name) await unlink(studyFilePath(name)).catch((error) => { if (error.code !== 'ENOENT') throw error; }); }
export async function saveStudyPdf(input: ReadableStream<Uint8Array>, maxBytes = MAX_PDF_BYTES): Promise<{ fileName: string; byteSize: number }> {
  await mkdir(studyDirectory(), { recursive: true });
  const fileName = `${randomUUID()}.pdf`, target = studyFilePath(fileName), temporary = `${target}.part`;
  let size = 0, signature = Buffer.alloc(0);
  const limit = new Transform({ transform(chunk: Buffer, _encoding, callback) {
    size += chunk.length;
    if (signature.length < 1024) signature = Buffer.concat([signature, chunk.subarray(0, 1024 - signature.length)]);
    callback(size > maxBytes ? new Error('PDF exceeds the 100 MB limit') : null, chunk);
  } });
  try {
    await pipeline(Readable.fromWeb(input as import('node:stream/web').ReadableStream<Uint8Array>), limit, createWriteStream(temporary, { flags: 'wx' }));
    if (!signature.includes(Buffer.from('%PDF-'))) throw new Error('Choose a valid PDF file');
    await rename(temporary, target); return { fileName, byteSize: size };
  } catch (error) { await unlink(temporary).catch(() => {}); throw error; }
}
export async function openStudyPdf(fileName: string) { const path = studyFilePath(fileName); try { const file = await stat(path); return file.isFile() ? { path, size: file.size } : null; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; } }
export async function studyPdfBase64(fileName: string) { return (await readFile(studyFilePath(fileName))).toString('base64'); }
