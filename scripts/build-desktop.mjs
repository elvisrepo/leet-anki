import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const require = createRequire(import.meta.url);
const build = `release-${Date.now()}-${randomBytes(4).toString('hex')}`;
function run(args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', env });
    const stop = () => child.kill('SIGTERM');
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    child.once('error', reject);
    child.once('exit', (code) => {
      process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
      if (code === 0) resolve();
      else reject(new Error(`Build command failed (${code ?? 'interrupted'}). The installed release has not changed.`));
    });
  });
}
try {
  for (const script of ['prepare-python-language', 'prepare-pdf-reader', 'prepare-excalidraw']) await run([`scripts/${script}.mjs`]);
  await mkdir('.desktop-builds', { recursive: true });
  await writeFile('.desktop-builds/tsconfig.json', JSON.stringify({ extends: '../tsconfig.json', include: ['../next-env.d.ts', '../**/*.ts', '../**/*.tsx', '../**/*.mts'], exclude: ['../node_modules', '../.next', '../.desktop-builds'] }, null, 2));
  // Turbopack currently panics when tracing the Anki venv's system-Python symlink.
  // Webpack builds the same production app without changing the dev bundler.
  await run([require.resolve('next/dist/bin/next'), 'build', '--webpack'], { ...process.env, LEETANKI_DESKTOP_BUILD: build });
  const temporary = `.desktop-builds/current-${build}.json`;
  await writeFile(temporary, JSON.stringify({ build, createdAt: new Date().toISOString() }) + '\n');
  await rename(temporary, '.desktop-builds/current.json');
  console.log(`Desktop production release ready: ${build}. Close and reopen LeetAnki to use it.`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
