import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { localAppUrl } from '../desktop/policy.mjs';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { matchesHost, validBuild, PRODUCTION_URL } from '../desktop/launch-config.mjs';
const require = createRequire(import.meta.url);
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const production = process.argv.includes('--production');
const appUrl = localAppUrl(process.env.LEETANKI_DESKTOP_URL ?? (production ? PRODUCTION_URL : undefined));
const url = new URL(appUrl);
let build;
let server, desktop, stopping = false;
async function identify() {
  try {
    const response = await fetch(`${appUrl}/api/desktop/health`, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    return response.ok && matchesHost(await response.json(), build);
  } catch { return false; }
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true; process.exitCode = code;
  desktop?.kill('SIGTERM'); server?.kill('SIGTERM');
  const timer = setTimeout(() => { desktop?.kill('SIGKILL'); server?.kill('SIGKILL'); }, 12_000); timer.unref();
}
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
try {
  if (production) {
    try {
      ({ build } = JSON.parse(await readFile('.desktop-builds/current.json', 'utf8')));
      if (!validBuild(build)) throw new Error('Invalid release identifier');
      await access(`.desktop-builds/${build}/BUILD_ID`);
    } catch { throw new Error('No complete desktop production release. Run npm run desktop:build first.'); }
  }
  if (!await identify()) {
    // Reuse a running server only when it identifies as this app. Never kill another service.
    const { createConnection } = await import('node:net');
    const occupied = await new Promise((resolve) => {
      const socket = createConnection({ host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)) });
      socket.setTimeout(1500);
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => { socket.destroy(); resolve(false); }); socket.once('timeout', () => { socket.destroy(); resolve(false); });
    });
    if (occupied) throw new Error(`${appUrl} is occupied, compiling, or running a different release. Close the previous desktop instance and try again. No existing service was stopped.`);
    if (url.protocol !== 'http:') throw new Error('Start your HTTPS app server separately before launching desktop.');
    console.log('Starting the local workspace server and its workers…');
    server = spawn(process.execPath, ['scripts/run-app.mjs', production ? 'start' : 'dev', '--hostname', url.hostname.replace(/^\[|\]$/g, ''), '--port', url.port || '80'], { stdio: 'inherit', env: { ...process.env, ...(build ? { LEETANKI_DESKTOP_BUILD: build } : {}) } });
    let exited = false;
    server.once('exit', () => { exited = true; if (desktop && !stopping) stop(1); });
    server.once('error', () => { exited = true; });
    const deadline = Date.now() + 180_000;
    while (!await identify()) {
      if (stopping || exited) throw new Error('The local workspace server stopped before it was ready.');
      if (Date.now() > deadline) throw new Error('The workspace server did not become ready within three minutes.');
      await sleep(500);
    }
  } else console.log(`Using your running workspace at ${appUrl}.`);
  if (!stopping) {
    const executable = require('electron');
    const env = { ...process.env, LEETANKI_DESKTOP_URL: appUrl, LEETANKI_DESKTOP_NODE: process.execPath,
      LEETANKI_DESKTOP_RUNNING_BUILD: build || '' };
    delete env.ELECTRON_RUN_AS_NODE;
    desktop = spawn(executable, ['desktop/main.mjs', ...process.argv.slice(2).filter((arg) => ['--smoke-test', '--capture-smoke-test', '--workspace-smoke-write', '--workspace-smoke-read'].includes(arg))], { stdio: 'inherit', env });
    desktop.once('error', (error) => { console.error(`Desktop could not launch: ${error.message}`); stop(1); });
    desktop.once('exit', (code) => stop(code ?? 0));
  }
} catch (error) { console.error(error.message); stop(1); }
