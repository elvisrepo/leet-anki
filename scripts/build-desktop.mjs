import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { releaseStore, runningBuilds, runtimeKey } from '../desktop/releases.mjs';
import { PRODUCTION_URL } from '../desktop/launch-config.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const require = createRequire(import.meta.url);
const rollback = process.argv.includes('--rollback');
let active, interrupted = false;
function stop() { interrupted = true; active?.kill('SIGTERM'); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
function run(executable, args, env = process.env) {
  if (interrupted) throw new Error('Update cancelled. The selected release has not changed.');
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: 'inherit', env }); active = child;
    child.once('error', reject);
    child.once('exit', (code) => {
      active = undefined;
      if (code === 0 && !interrupted) resolve();
      else reject(new Error(code === 75 ? 'Another desktop build or rollback is already running.' : 'Update did not finish. The selected release has not changed.'));
    });
  });
}
try {
  await mkdir('.desktop-builds', { recursive: true });
  if (!process.argv.includes('--locked')) {
    if (process.platform !== 'linux') throw new Error('Desktop build/update locking currently supports Linux.');
    // flock releases the lock even after a crash. --no-fork forwards signals to Node.
    await run('flock', ['--exclusive', '--nonblock', '--conflict-exit-code', '75', '--no-fork', '.desktop-builds/update.lock', process.execPath, fileURLToPath(import.meta.url), '--locked', ...(rollback ? ['--rollback'] : [])]);
  } else {
    const store = releaseStore('.desktop-builds');
    const key = await runtimeKey(root);
    if (rollback) {
      const selected = await store.rollback(key);
      console.log(`Previous release selected: ${selected.build}. Close and reopen LeetAnki to use it.`);
    } else {
      const build = `release-${Date.now()}-${randomBytes(4).toString('hex')}`;
      console.log('Preparing local editor, PDF and drawing assets…');
      for (const script of ['prepare-python-language', 'prepare-pdf-reader', 'prepare-excalidraw']) await run(process.execPath, [`scripts/${script}.mjs`]);
      await writeFile('.desktop-builds/tsconfig.json', JSON.stringify({ extends: '../tsconfig.json', include: ['../next-env.d.ts', '../**/*.ts', '../**/*.tsx', '../**/*.mts'], exclude: ['../node_modules', '../.next', '../.desktop-builds'] }, null, 2));
      console.log('Building the production app…');
      // Turbopack currently panics tracing the Anki venv's system-Python symlink.
      await run(process.execPath, [require.resolve('next/dist/bin/next'), 'build', '--webpack'], { ...process.env, LEETANKI_DESKTOP_BUILD: build });
      if (interrupted) throw new Error('Update cancelled. The selected release has not changed.');
      if (await runtimeKey(root) !== key) throw new Error('Dependencies changed during the build. Build again after dependency changes finish.');
      const pkg = JSON.parse(await readFile('package.json', 'utf8'));
      let revision = null;
      try { revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* Git is optional. */ }
      await store.promote({ build, appVersion: pkg.version, revision, runtimeKey: key, createdAt: new Date().toISOString() });
      // The release is already selected, so a cleanup problem must not fail the update.
      try {
        const running = await runningBuilds(process.env.LEETANKI_DESKTOP_URL || PRODUCTION_URL, process.env.LEETANKI_DESKTOP_RUNNING_BUILD);
        if (!running) console.log('Old builds were kept because the running app could not be identified.');
        else {
          const removed = await store.prune(running);
          if (removed.length) console.log(`Removed ${removed.length} old build${removed.length === 1 ? '' : 's'}. The previous release is kept for rollback.`);
        }
      } catch (error) { console.error(`Old builds could not be removed: ${error.message}`); }
      console.log(`Desktop production release ready: ${build}. Close and reopen LeetAnki to use it.`);
    }
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
