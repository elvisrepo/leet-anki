/**
 * Client-side Python runner: one lazily-created web worker that loads Pyodide
 * from the CDN on first use. Runs are serialized; a runaway script is stopped
 * by terminating the worker (the only reliable interrupt without SharedArrayBuffer).
 */

export type PythonRunResult =
  | { ok: true; output: string }
  | { ok: false; error: string };

const LOAD_TIMEOUT_MS = 90_000;
const RUN_TIMEOUT_MS = 12_000;

let worker: Worker | null = null;
let busy = false;
let counter = 0;

function getWorker(): Worker {
  if (!worker) worker = new Worker('/pyodide-worker.js', { type: 'module' });
  return worker;
}

export function runPython(code: string): Promise<PythonRunResult> {
  if (busy) return Promise.resolve({ ok: false, error: 'Another script is still running.' });
  busy = true;
  const w = getWorker();
  const id = ++counter;

  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (result: PythonRunResult) => {
      if (timer) clearTimeout(timer);
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onWorkerError);
      busy = false;
      resolve(result);
    };

    const onTimeout = () => {
      // a stuck worker can only be stopped by terminating it
      worker?.terminate();
      worker = null;
      finish({ ok: false, error: 'Stopped: script did not finish in time (check for an infinite loop).' });
    };

    const onWorkerError = () => {
      worker?.terminate();
      worker = null;
      finish({ ok: false, error: 'Failed to load the Python runtime — check your connection and try again.' });
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        id: number;
        phase?: 'loading' | 'ready';
        ok?: boolean;
        output?: string;
        error?: string;
      };
      if (data.id !== id) return;
      if (data.phase === 'ready') {
        if (timer) clearTimeout(timer);
        timer = setTimeout(onTimeout, RUN_TIMEOUT_MS);
        return;
      }
      if (data.phase === 'loading') return;
      if (data.ok) finish({ ok: true, output: data.output ?? '' });
      else finish({ ok: false, error: data.error ?? 'Unknown error' });
    };

    w.addEventListener('message', onMessage);
    w.addEventListener('error', onWorkerError);
    timer = setTimeout(onTimeout, LOAD_TIMEOUT_MS);
    w.postMessage({ id, code });
  });
}
