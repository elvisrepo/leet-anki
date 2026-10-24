import { db } from '../db/client';
import { attemptInsights, attemptInsightArtifacts } from '../db/schema';
import { validateInsightBackup, type InsightBackup } from './contracts';
import { decodeInsightImages } from './queries';

export async function exportInsightsByAttempt(): Promise<Map<number, InsightBackup[]>> {
  const rows = await db.select().from(attemptInsights);
  const images = await db.select().from(attemptInsightArtifacts);
  const grouped = new Map<number, InsightBackup[]>();
  for (const row of rows) {
    const review: InsightBackup = {
      id: row.id, status: row.status, model: row.model, fingerprint: row.fingerprint, generation: row.generation,
      input: row.input, result: row.result, error: row.error, usage: row.usage,
      createdAt: row.createdAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null,
      images: images.filter((img) => img.insightId === row.id).sort((a, b) => row.input.imageHashes.indexOf(a.hash) - row.input.imageHashes.indexOf(b.hash) || a.id.localeCompare(b.id)).map(({ id, bytes, hash, width, height }) => ({ id, base64: bytes.toString('base64'), hash, width, height })),
    };
    grouped.set(row.attemptId, [...grouped.get(row.attemptId) || [], review]);
  }
  return grouped;
}
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function restoreAttemptInsights(tx: Transaction, attemptId: number, reviews: InsightBackup[]) {
  for (const value of reviews) {
    const review = validateInsightBackup(value);
    const images = await decodeInsightImages(review.images);
    if (images.some((image, i) => image.hash !== review.images[i].hash)) throw new Error('Review image hash does not match backup');
    const pending = review.status === 'queued' || review.status === 'running';
    await tx.insert(attemptInsights).values({
      id: review.id, attemptId, model: review.model, fingerprint: review.fingerprint, generation: review.generation,
      input: review.input, result: review.result, usage: review.usage,
      status: pending ? 'failed' : review.status,
      error: pending ? 'Interrupted by backup restore. Generate another review explicitly to continue.' : review.error,
      createdAt: new Date(review.createdAt), finishedAt: pending ? new Date() : review.finishedAt ? new Date(review.finishedAt) : null,
    });
    if (images.length) await tx.insert(attemptInsightArtifacts).values(images.map((image) => ({ ...image, insightId: review.id })));
  }
}

