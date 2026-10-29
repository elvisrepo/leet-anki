import { readFile, writeFile, mkdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { restoreWorkspace } from './workspace-state.mjs';

/** Serialize writes and replace atomically, retaining the last complete snapshot. */
export function workspaceStore(file) {
  let pending = Promise.resolve();
  return {
    async read() {
      try {
        const restore = `${file}.restore`;
        if ((await stat(restore)).size <= 128_000) {
          const value = restoreWorkspace(JSON.parse(await readFile(restore, 'utf8')));
          await writeFile(`${file}.tmp`, JSON.stringify(value), { mode: 0o600 });
          await rename(`${file}.tmp`, file); await unlink(restore);
          return value;
        }
      } catch { /* Missing/invalid pending preferences leave current state intact. */ }
      try {
        if ((await stat(file)).size > 128_000) return restoreWorkspace(null);
        return restoreWorkspace(JSON.parse(await readFile(file, 'utf8')));
      } catch { return restoreWorkspace(null); }
    },
    save(value) {
      const data = JSON.stringify(restoreWorkspace(value));
      const write = pending.catch(() => {}).then(async () => {
        await mkdir(path.dirname(file), { recursive: true });
        const temporary = `${file}.tmp`;
        await writeFile(temporary, data, { mode: 0o600 });
        await rename(temporary, file);
      });
      pending = write;
      return write;
    },
  };
}
