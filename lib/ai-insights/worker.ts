import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { attemptInsights, attemptInsightArtifacts } from '../db/schema';
import { claimInsight, heartbeatInsightWorker } from './queries';
import { insightsConfig } from './config';
import { reviewWithGemini, safeProviderError, type ReviewProvider } from './gemini';
import { validateInsightResult } from './contracts';

export async function processNextInsight(provider: ReviewProvider = reviewWithGemini, shutdown?: AbortSignal) {
  await heartbeatInsightWorker();
  const job = await claimInsight();
  if (!job) return false;
  const guard = and(eq(attemptInsights.id, job.id), eq(attemptInsights.status, 'running'), eq(attemptInsights.claimToken, job.claimToken!));
  const controller = new AbortController();
  const onShutdown = () => controller.abort();
  shutdown?.addEventListener('abort', onShutdown, { once: true });
  if (shutdown?.aborted) controller.abort();
  let checking = false;
  const interval = setInterval(async () => {
    if (checking) return;
    checking = true;
    try {
      const rows = await db.update(attemptInsights).set({ leaseUntil: new Date(Date.now() + 45_000) }).where(guard).returning({ id: attemptInsights.id });
      if (!rows.length) controller.abort();
      await heartbeatInsightWorker();
    } catch { controller.abort(); } finally { checking = false; }
  }, 5000);
  const timeout = setTimeout(() => controller.abort(), insightsConfig().timeoutMs);
  try {
    const images = await db.select().from(attemptInsightArtifacts).where(eq(attemptInsightArtifacts.insightId, job.id));
    const result = await provider(job.input, images, job.model, controller.signal);
    if (controller.signal.aborted) throw new Error('Interrupted');
    validateInsightResult(result.result, job.input, images.map((image) => image.id));
    await db.update(attemptInsights).set({ status: 'succeeded', result: result.result, usage: result.usage, finishedAt: new Date(), claimToken: null, leaseUntil: null }).where(guard);
  } catch (error) {
    await db.update(attemptInsights).set({ status: 'failed', error: safeProviderError(error), finishedAt: new Date(), claimToken: null, leaseUntil: null }).where(guard);
  } finally {
    clearInterval(interval); clearTimeout(timeout);
    shutdown?.removeEventListener('abort', onShutdown);
  }
  return true;
}
