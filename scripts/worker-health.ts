type WorkerState = 'starting' | 'ready' | 'working' | 'error' | 'disabled' | 'stopped';
/** Supervisor IPC only. No database writes, provider calls, or error payloads. */
export function workerHealth() {
  let state: WorkerState = 'starting';
  const send = (success = false) => {
    try { if (process.connected && process.send) process.send({ type: 'worker-health', state, success }, () => {}); }
    catch { /* A closing supervisor must not interrupt worker cleanup. */ }
  };
  const timer = setInterval(send, 10_000); timer.unref(); send();
  return {
    report(next: WorkerState, success = false) { state = next; send(success); },
    close() { clearInterval(timer); if (state !== 'disabled') state = 'stopped'; send(); },
  };
}
