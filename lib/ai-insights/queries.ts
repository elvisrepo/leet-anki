import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '../db/client';
import { attemptInsights, attemptInsightArtifacts, attempts, problems, problemDescriptions, insightDailyUsage, insightWorkerHealth } from '../db/schema';
import { insightsConfig } from './config';
import { MAX_ARTIFACT_BYTES, submitSchema, type InsightDetail, type InsightSummary, type InsightSubmit } from './contracts';
import { buildInsightSource, hash } from './source';

export class InsightError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const lock = sql`select pg_advisory_xact_lock(847216392)`;
export async function getInsightSource(attemptId: number, reader: Pick<typeof db, 'select'> = db) {
  const [row] = await reader.select({ title: problems.title, slug: problems.slug, track: problems.track, statement: problemDescriptions.html, description: problems.description, code: attempts.code, scene: attempts.scene, durationSeconds: attempts.durationSeconds })
    .from(attempts).innerJoin(problems, eq(attempts.problemId, problems.id)).leftJoin(problemDescriptions, eq(problems.id, problemDescriptions.problemId)).where(eq(attempts.id, attemptId));
  if (!row) throw new InsightError('Attempt not found', 404);
  if (row.track !== 'dsa') throw new InsightError('AI solution insights currently support coding attempts.');
  return buildInsightSource({ ...row, statement: row.statement || row.description });
}
type SummaryRow = Pick<typeof attemptInsights.$inferSelect, 'id' | 'status' | 'model' | 'createdAt' | 'finishedAt' | 'error' | 'usage'>;
export const insightSummary = (row: SummaryRow): InsightSummary => ({ id: row.id, status: row.status, model: row.model, createdAt: row.createdAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null, error: row.error, usage: row.usage });
export async function listInsights(attemptId: number) {
  return (await db.select({ id: attemptInsights.id, status: attemptInsights.status, model: attemptInsights.model, createdAt: attemptInsights.createdAt, finishedAt: attemptInsights.finishedAt, error: attemptInsights.error, usage: attemptInsights.usage }).from(attemptInsights).where(eq(attemptInsights.attemptId, attemptId)).orderBy(desc(attemptInsights.createdAt))).map(insightSummary);
}
export async function insightsAvailability() {
  const [usage] = await db.select().from(insightDailyUsage).where(sql`${insightDailyUsage.day} = (now() at time zone 'UTC')::date`);
  const [health] = await db.select().from(insightWorkerHealth).where(eq(insightWorkerHealth.id, 'worker'));
  const config = insightsConfig();
  return { ...config, timeoutMs: undefined, remaining: Math.max(0, config.dailyLimit - (usage?.requests ?? 0)), workerOnline: Boolean(health && Date.now() - health.heartbeatAt.getTime() < 45_000) };
}
export async function decodeInsightImages(images: InsightSubmit['images']) {
  if (new Set(images.map((img) => img.id)).size !== images.length) throw new InsightError('Duplicate sketch images.');
  let total = 0;
  const output = [];
  for (const image of images) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64) || image.base64.length % 4) throw new InsightError('Invalid sketch image encoding.');
    const bytes = Buffer.from(image.base64, 'base64'); total += bytes.length;
    if (total > MAX_ARTIFACT_BYTES || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new InsightError('Sketch images must be PNGs totaling at most 6 MB.');
    try {
      const imageDecoder = sharp(bytes, { limitInputPixels: 4096 * 4096 });
      const metadata = await imageDecoder.metadata();
      if (metadata.format !== 'png' || !metadata.width || !metadata.height || metadata.width > 4096 || metadata.height > 4096 || (metadata.pages ?? 1) !== 1) throw new Error('dimensions');
      // Force a full decode: header-only checks would accept corrupt images.
      await imageDecoder.stats();
      output.push({ id: image.id, bytes, hash: hash(bytes), width: metadata.width, height: metadata.height });
    } catch { throw new InsightError('A sketch image is invalid or exceeds 4096 pixels per side.'); }
  }
  return output;
}
export async function enqueueInsight(attemptId: number, value: unknown) {
  const config = insightsConfig();
  if (!config.enabled) throw new InsightError('Gemini is not configured on this server.', 503);
  const parsed = submitSchema.safeParse(value);
  if (!parsed.success) throw new InsightError('Invalid review request. Prepare the saved solution again.');
  const request = parsed.data;
  const images = await decodeInsightImages(request.images);
  return db.transaction(async (tx) => {
    await tx.execute(lock);
    const [attempt] = await tx.select({ id: attempts.id }).from(attempts).where(eq(attempts.id, attemptId)).for('update');
    if (!attempt) throw new InsightError('Attempt not found', 404);
    const source = await getInsightSource(attemptId, tx);
    if (source.input.sourceHash !== request.sourceHash) throw new InsightError('The saved source changed. Close and reopen insights to prepare it again.', 409);
    if (request.codeOnly && images.length) throw new InsightError('Code-only reviews cannot contain sketch images.');
    if (!request.codeOnly && (!source.hasSketch || source.missingImages || !images.length)) throw new InsightError('The saved sketch cannot be included. Choose a code-only review or fix the saved sketch.');
    const input = { ...source.input, imageHashes: images.map((image) => image.hash), ...(request.codeOnly ? { labels: [], elementIds: [], warnings: [...source.input.warnings, 'Learner chose a code-only review; sketch content was not submitted.'] } : {}) };
    const fingerprint = hash(JSON.stringify({ input, model: config.model, images: images.map(({ id, hash: digest }) => ({ id, hash: digest })) }));
    const generation = request.generation || 'original';
    const [same] = await tx.select().from(attemptInsights).where(and(eq(attemptInsights.attemptId, attemptId), eq(attemptInsights.fingerprint, fingerprint), eq(attemptInsights.generation, generation)));
    if (same) return insightSummary(same);
    const [active] = await tx.select().from(attemptInsights).where(and(eq(attemptInsights.attemptId, attemptId), inArray(attemptInsights.status, ['queued', 'running'])));
    if (active) return insightSummary(active);
    const [versions] = await tx.select({ count: sql<number>`count(*)::int` }).from(attemptInsights).where(eq(attemptInsights.attemptId, attemptId));
    if (versions.count >= 100) throw new InsightError('This attempt has 100 review versions. Delete an old review before generating another.');
    const [used] = await tx.select().from(insightDailyUsage).where(sql`${insightDailyUsage.day} = (now() at time zone 'UTC')::date`);
    const [pending] = await tx.select({ count: sql<number>`count(*)::int` }).from(attemptInsights).where(eq(attemptInsights.status, 'queued'));
    if ((used?.requests ?? 0) + pending.count >= config.dailyLimit) throw new InsightError('Daily review limit reached or reserved by queued reviews. Try again tomorrow (UTC).', 429);
    const [row] = await tx.insert(attemptInsights).values({ id: randomUUID(), attemptId, model: config.model, fingerprint, generation, input }).returning();
    if (images.length) await tx.insert(attemptInsightArtifacts).values(images.map((image) => ({ ...image, insightId: row.id })));
    return insightSummary(row);
  });
}
export async function getInsight(id: string): Promise<InsightDetail | null> {
  const [row] = await db.select().from(attemptInsights).where(eq(attemptInsights.id, id));
  if (!row) return null;
  const images = await db.select({ id: attemptInsightArtifacts.id }).from(attemptInsightArtifacts).where(eq(attemptInsightArtifacts.insightId, id));
  return { ...insightSummary(row), input: row.input, result: row.result, imageIds: images.map((image) => image.id) };
}
export async function cancelOrDeleteInsight(id: string) {
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(attemptInsights).where(eq(attemptInsights.id, id)).for('update');
    if (!row) throw new InsightError('Review not found', 404);
    if (row.status === 'queued' || row.status === 'running') await tx.update(attemptInsights).set({ status: 'cancelled', cancelRequestedAt: new Date(), finishedAt: new Date(), claimToken: null, leaseUntil: null }).where(eq(attemptInsights.id, id));
    else await tx.delete(attemptInsights).where(eq(attemptInsights.id, id));
  });
}
export async function heartbeatInsightWorker() {
  await db.insert(insightWorkerHealth).values({ id: 'worker', heartbeatAt: new Date() }).onConflictDoUpdate({ target: insightWorkerHealth.id, set: { heartbeatAt: new Date() } });
}
export async function claimInsight() {
  const config = insightsConfig();
  if (!config.enabled) return null;
  return db.transaction(async (tx) => {
    await tx.execute(lock);
    // Never automatically repeat a possibly completed provider request after a crash.
    await tx.update(attemptInsights).set({ status: 'failed', error: 'The review worker was interrupted. Retry explicitly; the earlier request may have used quota.', finishedAt: new Date(), claimToken: null, leaseUntil: null }).where(sql`${attemptInsights.status} = 'running' and ${attemptInsights.leaseUntil} < now()`);
    const [running] = await tx.select({ id: attemptInsights.id }).from(attemptInsights).where(eq(attemptInsights.status, 'running')).limit(1);
    if (running) return null;
    const [recent] = await tx.select().from(insightDailyUsage).orderBy(desc(insightDailyUsage.day)).limit(1);
    if (recent?.lastRequestedAt && Date.now() - recent.lastRequestedAt.getTime() < 60_000) return null;
    const [usage] = await tx.select().from(insightDailyUsage).where(sql`${insightDailyUsage.day} = (now() at time zone 'UTC')::date`);
    if ((usage?.requests ?? 0) >= config.dailyLimit) return null;
    const [row] = await tx.select().from(attemptInsights).where(eq(attemptInsights.status, 'queued')).orderBy(asc(attemptInsights.createdAt)).limit(1).for('update', { skipLocked: true });
    if (!row) return null;
    const token = randomUUID();
    const [claimed] = await tx.update(attemptInsights).set({ status: 'running', claimToken: token, startedAt: new Date(), leaseUntil: new Date(Date.now() + 45_000) }).where(eq(attemptInsights.id, row.id)).returning();
    await tx.execute(sql`insert into insight_daily_usage(day, requests, last_requested_at) values ((now() at time zone 'UTC')::date, 1, now()) on conflict(day) do update set requests = insight_daily_usage.requests + 1, last_requested_at = now()`);
    return claimed;
  });
}
