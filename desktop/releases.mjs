import { readFile, writeFile, rename, access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { validBuild } from './launch-config.mjs';

function release(value) {
  if (!value || !validBuild(value.build)) return null;
  return { build: value.build, createdAt: typeof value.createdAt === 'string' ? value.createdAt : null,
    appVersion: typeof value.appVersion === 'string' ? value.appVersion : null,
    revision: typeof value.revision === 'string' ? value.revision : null,
    runtimeKey: typeof value.runtimeKey === 'string' ? value.runtimeKey : null };
}
export async function runtimeKey(root) {
  const [manifest, lock] = await Promise.all([readFile(path.join(root, 'package.json')), readFile(path.join(root, 'pnpm-lock.yaml'))]);
  const pkg = JSON.parse(manifest.toString());
  const dependencies = JSON.stringify({ dependencies: pkg.dependencies, devDependencies: pkg.devDependencies, engines: pkg.engines, packageManager: pkg.packageManager });
  return createHash('sha256').update(`${process.platform}:${process.arch}:${process.versions.node.split('.')[0]}:`).update(dependencies).update(lock).digest('hex');
}
/** Mutations must run under the build command's OS lock. Reads see complete files. */
export function releaseStore(directory) {
  const currentFile = path.join(directory, 'current.json');
  async function complete(value) {
    const item = release(value);
    if (!item) return null;
    try { await access(path.join(directory, item.build, 'BUILD_ID')); return item; } catch { return null; }
  }
  async function read() {
    try {
      const value = JSON.parse(await readFile(currentFile, 'utf8'));
      return { current: await complete(value), previous: await complete(value.previous) };
    } catch { return { current: null, previous: null }; }
  }
  async function write(current, previous) {
    await mkdir(directory, { recursive: true });
    const temporary = path.join(directory, `selection-${randomUUID()}.json`);
    await writeFile(temporary, JSON.stringify({ ...current, previous }) + '\n', { mode: 0o600 });
    await rename(temporary, currentFile);
  }
  return {
    read,
    async promote(value) {
      const next = await complete(value);
      if (!next) throw new Error('The new release is incomplete. The selected release has not changed.');
      const { current, previous } = await read();
      await write(next, current?.build === next.build ? previous : current);
    },
    async rollback(key) {
      const { current, previous } = await read();
      if (!previous) throw new Error('No complete previous release is available.');
      if (previous.runtimeKey && previous.runtimeKey !== key) throw new Error('Dependencies or the Node runtime changed. Restore matching dependencies before using this previous release.');
      await write(previous, current);
      return previous;
    },
  };
}
