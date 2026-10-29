// GUI entry point: fixed Node executable, no terminal, private diagnostic log.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, rename } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTION_URL } from '../desktop/launch-config.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const require = createRequire(import.meta.url);
const env = { ...process.env, LEETANKI_DESKTOP_URL: process.env.LEETANKI_DESKTOP_URL || PRODUCTION_URL };
delete env.ELECTRON_RUN_AS_NODE;
const directory = path.join(process.env.XDG_STATE_HOME || path.join(homedir(), '.local/state'), 'leetanki');
await mkdir(directory, { recursive: true, mode: 0o700 });
const log = path.join(directory, 'desktop.log');
env.LEETANKI_DESKTOP_LOG = log;
await rename(log, `${log}.previous`).catch(() => {});
const fd = openSync(log, 'a', 0o600);
let child;
process.on('SIGTERM', () => child?.kill('SIGTERM'));
process.on('SIGINT', () => child?.kill('SIGINT'));
function run(executable, args, extra = {}) {
  return new Promise((resolve) => {
    child = spawn(executable, args, { env: { ...env, ...extra }, stdio: ['ignore', fd, fd] });
    child.once('error', () => resolve(1)); child.once('exit', (code) => resolve(code ?? 1));
  });
}
let code;
do {
  const checks = process.argv.slice(2).filter((arg) => ['--smoke-test', '--capture-smoke-test'].includes(arg));
  code = await run(process.execPath, ['scripts/run-desktop.mjs', '--production', ...checks]);
  if (code && checks.length) { process.exitCode = code; break; }
  if (code) code = await run(require('electron'), ['desktop/startup-error.mjs'], { LEETANKI_DESKTOP_LOG: log });
} while (code === 10);
closeSync(fd);
