import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import path from 'node:path';

export const WORKER_STATES = ['starting', 'ready', 'working', 'error', 'disabled', 'stopped'];
export function runtimeStatus(root) {
  const parent = path.join(root, '.desktop-runtime');
  let directory;
  try { mkdirSync(parent, { recursive: true, mode: 0o700 }); directory = mkdtempSync(path.join(parent, 'host-')); }
  catch { console.error('Runtime health reporting is unavailable; the app will continue.'); return { file: '', message() {}, exited() {}, close() {} }; }
  const file = path.join(directory, 'status.json');
  const workers = { ai: { state: 'starting', seenAt: Date.now(), lastSuccessAt: null }, journal: { state: 'starting', seenAt: Date.now(), lastSuccessAt: null } };
  let pending = Promise.resolve(), closed = false, warned = false;
  const publish = () => {
    if (closed) return;
    const data = JSON.stringify({ version: 1, seenAt: Date.now(), workers });
    pending = pending.catch(() => {}).then(async () => {
      if (closed) return;
      await writeFile(`${file}.tmp`, data, { mode: 0o600 });
      if (!closed) await rename(`${file}.tmp`, file);
    }).catch(() => { if (!warned) { console.error('Runtime health status could not be saved.'); warned = true; } });
  };
  const timer = setInterval(publish, 5000); timer.unref(); publish();
  return {
    file,
    message(name, value) {
      if (!Object.hasOwn(workers, name) || value?.type !== 'worker-health' || !WORKER_STATES.includes(value.state)) return;
      const previous = workers[name];
      workers[name] = { state: value.state, seenAt: Date.now(), lastSuccessAt: value.success === true ? Date.now() : previous.lastSuccessAt };
      publish();
    },
    exited(name) {
      if (workers[name].state !== 'disabled') workers[name] = { ...workers[name], state: 'stopped', seenAt: Date.now() };
      publish();
    },
    close() { closed = true; clearInterval(timer); try { rmSync(directory, { recursive: true, force: true }); } catch { /* Cleanup must not block shutdown. */ } },
  };
}
