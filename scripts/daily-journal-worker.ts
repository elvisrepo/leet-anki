import { setTimeout as sleep } from 'node:timers/promises';
import { loadEnvConfig } from '@next/env';
import { workerHealth } from './worker-health';
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');

async function main() {
  const health = workerHealth();
  const { ensureDailyJournal } = await import('../lib/daily-journal');
  const { closeDb } = await import('../lib/db/client');
  const shutdown = new AbortController();
  process.on('SIGTERM', () => shutdown.abort());
  process.on('SIGINT', () => shutdown.abort());
  console.log('Daily journal worker ready (one entry per day in your configured timezone).');
  try {
    do {
      try { health.report('working'); await ensureDailyJournal(); health.report('ready', true); }
      catch { health.report('error'); console.error('Daily journal could not be prepared. Check database availability; it will be checked again in one minute.'); }
      if (process.argv.includes('--once')) break;
      await sleep(60_000, undefined, { signal: shutdown.signal }).catch(() => {});
    } while (!shutdown.signal.aborted);
  } finally { health.close(); await closeDb(); }
}
main().catch(() => { console.error('Daily journal worker could not start. Check configuration.'); process.exitCode = 1; });
