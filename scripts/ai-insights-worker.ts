import { setTimeout as sleep } from 'node:timers/promises';
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');

async function main() {
  const { processNextInsight } = await import('../lib/ai-insights/worker');
  const { insightsConfig } = await import('../lib/ai-insights/config');
  const { closeDb } = await import('../lib/db/client');
  const { THOROUGH_RUBRIC_VERSION: REVIEW_RUBRIC_VERSION } = await import('../lib/ai-insights/rubric');
  const shutdown = new AbortController();
  process.on('SIGTERM', () => shutdown.abort()); process.on('SIGINT', () => shutdown.abort());
  if (!insightsConfig().enabled) { console.log('AI insights worker disabled: GEMINI_API_KEY is not configured.'); await closeDb(); return; }
  console.log(`AI insights worker ready (rubric ${REVIEW_RUBRIC_VERSION}; four detailed dimensions; one request at a time, no automatic provider retries).`);
  try {
    do {
      try { await processNextInsight(undefined, shutdown.signal); }
      catch { console.error('AI insights worker could not process its queue. Check database availability.'); }
      if (process.argv.includes('--once')) break;
      await sleep(5000, undefined, { signal: shutdown.signal }).catch(() => {});
    } while (!shutdown.signal.aborted);
  } finally { await closeDb(); }
}
main().catch(() => { console.error('AI insights worker could not start. Check configuration and migrations.'); process.exitCode = 1; });
