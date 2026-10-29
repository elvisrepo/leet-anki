import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { runtimeStatus } from '../desktop/runtime-status.mjs';
const require = createRequire(import.meta.url);
const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const health = runtimeStatus(process.cwd());
const env = { ...process.env, LEETANKI_RUNTIME_STATUS_FILE: health.file, NODE_ENV: mode === 'start' ? 'production' : 'development' };
// Supervise the long-lived processes; none is a detached background promise.
const children = [
  spawn(process.execPath, [require.resolve('next/dist/bin/next'), mode, ...process.argv.slice(3)], { stdio: 'inherit', env }),
  spawn(process.execPath, ['--import', 'tsx', 'scripts/ai-insights-worker.ts'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'], env }),
  spawn(process.execPath, ['--import', 'tsx', 'scripts/daily-journal-worker.ts'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'], env }),
];
for (const [index, name] of [[1, 'ai'], [2, 'journal']]) {
  children[index].on('message', (value) => health.message(name, value));
  children[index].on('exit', () => health.exited(name));
  children[index].on('error', () => health.exited(name));
}
process.on('exit', () => health.close());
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

children[2].on('error', () => console.error('Daily journal worker did not start; the web app is still available.'));
children[2].on('exit', (code) => { if (!stopping && code) console.error('Daily journal worker exited; run npm run journal:daily after fixing configuration.'); });
