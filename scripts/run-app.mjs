import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const mode = process.argv[2] === 'start' ? 'start' : 'dev';
// Supervise both long-lived processes; neither is a detached background promise.
const children = [
  spawn(process.execPath, [require.resolve('next/dist/bin/next'), mode, ...process.argv.slice(3)], { stdio: 'inherit' }),
  spawn(process.execPath, ['--import', 'tsx', 'scripts/ai-insights-worker.ts'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: mode === 'start' ? 'production' : 'development' } }),
];
let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true; process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
  const timer = setTimeout(() => { for (const child of children) child.kill('SIGKILL'); }, 10_000);
  timer.unref();
};
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
children[0].on('exit', (code) => stop(code ?? 0));
children[0].on('error', () => stop(1));
children[1].on('error', () => console.error('AI insights worker did not start; the web app is still available.'));
children[1].on('exit', (code) => { if (!stopping && code) console.error('AI insights worker exited; run npm run insights:worker after fixing configuration.'); });
