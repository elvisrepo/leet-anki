import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const profile = await mkdtemp(path.join(tmpdir(), 'leetanki-restore-check-'));
try {
  for (const phase of ['write', 'read']) {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', `--workspace-smoke-${phase}`], {
        stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LEETANKI_DESKTOP_PROFILE: profile },
      });
      let output = '';
      child.stdout.on('data', (data) => { output += data; process.stdout.write(data); });
      child.stderr.on('data', (data) => process.stderr.write(data));
      const timer = setTimeout(() => child.kill('SIGTERM'), 60_000);
      child.once('error', reject);
      child.once('exit', (code) => {
        clearTimeout(timer);
        if (code === 0 && output.includes(`DESKTOP_WORKSPACE_${phase.toUpperCase()}_OK`)) resolve();
        else reject(new Error(`Workspace ${phase} check failed (${code}).`));
      });
    });
  }
} finally { await rm(profile, { recursive: true, force: true }); }
