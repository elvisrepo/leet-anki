import { setTimeout as sleep } from 'node:timers/promises';
import { loadEnvConfig } from '@next/env';
import { workerHealth } from './worker-health';
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');

async function main() {
  const health = workerHealth();
  const { processNextInsight } = await import('../lib/ai-insights/worker');
  const { insightsConfig } = await import('../lib/ai-insights/config');
  const { closeDb } = await import('../lib/db/client');
  const { THOROUGH_RUBRIC_VERSION: REVIEW_RUBRIC_VERSION } = await import('../lib/ai-insights/rubric');
  const shutdown = new AbortController();
  process.on('SIGTERM', () => shutdown.abort()); process.on('SIGINT', () => shutdown.abort());
  if (!insightsConfig().enabled) { health.report('disabled'); health.close(); console.log('AI insights worker disabled: GEMINI_API_KEY is not configured.'); await closeDb(); return; }
  console.log(`AI insights worker ready (rubric ${REVIEW_RUBRIC_VERSION}; four detailed dimensions; one request at a time, no automatic provider retries).`);
  try {
    do {
      try { health.report('working'); await processNextInsight(undefined, shutdown.signal); health.report('ready', true); }
      catch { health.report('error'); console.error('AI insights worker could not process its queue. Check database availability.'); }
      if (process.argv.includes('--once')) break;
      await sleep(5000, undefined, { signal: shutdown.signal }).catch(() => {});
    } while (!shutdown.signal.aborted);
  } finally { health.close(); await closeDb(); }
}
main().catch(() => { console.error('AI insights worker could not start. Check configuration and migrations.'); process.exitCode = 1; });
