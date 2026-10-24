import { InsightError } from './queries';
import { MAX_REQUEST_BYTES } from './contracts';

export function checkInsightOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) throw new InsightError('Cross-origin review requests are not allowed.', 403);
}
export function parseAttemptId(value: string) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new InsightError('Invalid attempt ID');
  return id;
}
export function parseInsightId(value: string) {
  if (!/^[a-f\d-]{36}$/i.test(value)) throw new InsightError('Invalid review ID');
  return value;
}
export async function readInsightBody(request: Request) {
  if (!request.body || Number(request.headers.get('content-length') || 0) > MAX_REQUEST_BYTES) throw new InsightError('Review request exceeds the upload limit.', 413);
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const next = await reader.read(); if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_REQUEST_BYTES) { await reader.cancel(); throw new InsightError('Review request exceeds the upload limit.', 413); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new InsightError('Invalid review JSON'); }
}
export function insightHttpError(error: unknown) {
  return Response.json({ error: error instanceof InsightError ? error.message : 'Could not prepare the review. Check saved inputs and try again.' }, { status: error instanceof InsightError ? error.status : 400 });
}
