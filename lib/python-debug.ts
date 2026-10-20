/**
 * Client wrapper around public/python-debug-worker.js.
 *
 * A debug pause is a cooperative stop: the worker replays the script from the
 * start on every resume, so the JS side only ever waits for a single message
 * per request. A runaway script is stopped by terminating the worker.
 */

export interface DebugLocal {
  name: string;
  value: string;
  type: string;
}

export interface DebugFrame {
  function: string;
  line: number;
  locals: DebugLocal[];
}

export interface DebugPaused {
  kind: 'paused';
  reason: 'breakpoint' | 'step';
  line: number;
  frames: DebugFrame[];
  output: string;
}

export interface DebugFinished {
  kind: 'finished';
  ok: boolean;
  output: string;
  error?: string;
  traceback?: string;
  line?: number;
}

export interface DebugStopped {
  kind: 'stopped';
}

export type DebugResponse = DebugPaused | DebugFinished | DebugStopped;

export type DebugStepAction = 'continue' | 'over' | 'into' | 'out';

const LOAD_TIMEOUT_MS = 90_000;
const OP_TIMEOUT_MS = 20_000;

let worker: Worker | null = null;
let pending: ((response: DebugResponse) => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let counter = 0;

function settle(response: DebugResponse) {
  const resolve = pending;
  pending = null;
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  resolve?.(response);
}

function terminateWorker() {
  worker?.terminate();
  worker = null;
}

function fail(message: string) {
  terminateWorker();
  settle({ kind: 'finished', ok: false, output: '', error: message });
}

function request(
  message: { type: 'run'; code: string } | { type: 'start'; code: string; breakpoints: number[] } | { type: 'command'; action: DebugStepAction | 'stop' },
): Promise<DebugResponse> {
  if (pending) {
    return Promise.resolve({
      kind: 'finished',
      ok: false,
      output: '',
      error: 'Another script is still running.',
    });
  }

  if (!worker) worker = new Worker('/python-debug-worker.js', { type: 'module' });
  const id = ++counter;
  const active = worker;

  return new Promise<DebugResponse>((resolve) => {
    pending = resolve;

    const arm = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        fail('Stopped: the script did not finish in time (check for an infinite loop).');
      }, ms);
    };

    const cleanup = () => {
      active.removeEventListener('message', onMessage);
      active.removeEventListener('error', onWorkerError);
    };

    const onWorkerError = () => {
      cleanup();
      fail('Failed to load the Python runtime — check your connection and try again.');
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        id?: number;
        phase?: 'loading' | 'ready';
      } & Partial<DebugResponse>;
      if (data.id !== id) return;
      if (data.phase === 'loading') {
        arm(LOAD_TIMEOUT_MS);
        return;
      }
      if (data.phase === 'ready') {
        arm(OP_TIMEOUT_MS);
        return;
      }
      if (!data.kind) return;
      cleanup();
      settle(data as DebugResponse);
    };

    active.addEventListener('message', onMessage);
    active.addEventListener('error', onWorkerError);
    arm(LOAD_TIMEOUT_MS);
    active.postMessage({ id, ...message });
  });
}

/** Execute without breakpoints. */
export function runPythonDebug(code: string): Promise<DebugResponse> {
  return request({ type: 'run', code });
}

/** Start a debug session and stop at the first breakpoint (or run to completion). */
export function startPythonDebug(code: string, breakpoints: number[]): Promise<DebugResponse> {
  return request({ type: 'start', code, breakpoints });
}

/** Continue / step in a paused session. */
export function stepPythonDebug(action: DebugStepAction | 'stop'): Promise<DebugResponse> {
  return request({ type: 'command', action });
}

/** Kill the worker while a run is in flight (also cancels an infinite loop). */
export function abortPythonDebug(): void {
  if (!pending) return;
  terminateWorker();
  settle({ kind: 'stopped' });
}
