import { readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { restoreWorkspace } from './workspace-state.mjs';

/** Serialize writes and replace atomically, retaining the last complete snapshot. */
export function workspaceStore(file) {
  let pending = Promise.resolve();
  return {
    async read() {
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
