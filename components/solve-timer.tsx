'use client';

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import {
  DEFAULT_TIMER_MINUTES,
  TIMER_PRESETS,
  formatTimerClock,
  isTimerExpired,
  parseStoredTimer,
  remainingSeconds,
  timerElapsedSeconds,
  timerOvertimeSeconds,
  timerStorageKey,
  toggleTimerPause,
  type StoredTimer,
} from '@/lib/solve-timer';

const TIMER_EVENT = 'leetanki:solve-timer';

function subscribeToTimer(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(TIMER_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(TIMER_EVENT, callback);
  };
}

function writeTimer(problemId: number, timer: StoredTimer | null) {
  const key = timerStorageKey(problemId);
  if (timer) window.localStorage.setItem(key, JSON.stringify(timer));
  else window.localStorage.removeItem(key);
  window.dispatchEvent(new Event(TIMER_EVENT));
}

export interface SolveTimerHandle {
  getElapsedSeconds: () => number | undefined;
  startIfIdle: () => void;
  stop: () => void;
}

export function SolveTimer({
  problemId,
  leetcodeUrl,
  presets = TIMER_PRESETS,
  defaultMinutes = DEFAULT_TIMER_MINUTES,
  expiredHint = 'Stuck? Check the hints or the solution, or keep going.',
  timerLabel = 'Solve timer',
  ref,
}: {
  problemId: number;
  leetcodeUrl?: string;
  presets?: readonly number[];
  defaultMinutes?: number;
  expiredHint?: string;
  timerLabel?: string;
  ref?: Ref<SolveTimerHandle>;
}) {
  const [now, setNow] = useState(() => Date.now());
  const subscribe = useCallback((onStoreChange: () => void) => subscribeToTimer(() => {
    setNow(Date.now());
    onStoreChange();
  }), []);
  const getRawTimer = useCallback(
    () => window.localStorage.getItem(timerStorageKey(problemId)),
    [problemId],
  );
  const rawTimer = useSyncExternalStore(subscribe, getRawTimer, () => null);
  const timer = useMemo(() => parseStoredTimer(rawTimer), [rawTimer]);
  const [selectedMinutes, setSelectedMinutes] = useState(defaultMinutes);

  const keepGoingAt = timer?.keepGoingAt ?? null;
  const paused = timer?.pausedAt !== undefined;
  const expired = timer !== null && keepGoingAt === null && isTimerExpired(timer, now);
  const ticking = timer !== null && !paused && !expired;
  const remaining = timer ? remainingSeconds(timer, now) : 0;
  const overtime = timer ? timerOvertimeSeconds(timer, now) : 0;
  const phase =
    timer === null ? 'idle' : keepGoingAt !== null ? 'overtime' : expired ? 'expired' : 'running';
  const timerMinutes = timer ? Math.round(timer.durationSeconds / 60) : 0;

  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ticking]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const start = useCallback(
    (minutes: number) => {
      const startedAt = Date.now();
      setSelectedMinutes(minutes);
      setNow(startedAt);
      writeTimer(problemId, { durationSeconds: minutes * 60, startedAt, keepGoingAt: null });
    },
    [problemId],
  );

  const stop = useCallback(() => {
    writeTimer(problemId, null);
    setNow(Date.now());
  }, [problemId]);

  const keepGoing = () => {
    if (!timer) return;
    const at = Date.now();
    setNow(at);
    writeTimer(problemId, { ...timer, keepGoingAt: at });
  };

  const togglePause = () => {
    if (!timer || getRawTimer() !== rawTimer) return;
    const at = Date.now();
    setNow(at);
    const next = toggleTimerPause(timer, at);
    if (next !== timer) writeTimer(problemId, next);
  };

  const getElapsedSeconds = useCallback(() => {
    if (!timer) return undefined;
    return timerElapsedSeconds(timer, Date.now());
  }, [timer]);

  const startIfIdle = useCallback(() => {
    if (timer !== null) return;
    start(selectedMinutes);
  }, [selectedMinutes, start, timer]);

  useImperativeHandle(
    ref,
    () => ({ getElapsedSeconds, startIfIdle, stop }),
    [getElapsedSeconds, startIfIdle, stop],
  );

  return (
    <>
      <div
        role="group"
        aria-label={timerLabel}
        className={cn(
          'flex items-center gap-1 rounded-lg border bg-panel px-1.5 py-1 text-xs max-lg:mr-auto',
          expired ? 'border-amber-500/60' : 'border-panel-border',
        )}
      >
        {phase === 'idle' ? (
          <>
            <span className="px-1 text-[10px] font-semibold tracking-wide text-muted uppercase">
              Timer
            </span>
            {presets.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={selectedMinutes === minutes}
                onClick={() => setSelectedMinutes(minutes)}
                className={cn(
                  'cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors',
                  selectedMinutes === minutes
                    ? 'bg-accent/20 text-accent'
                    : 'text-muted hover:text-slate-200',
                )}
              >
                {minutes}m
              </button>
            ))}
            <button
              type="button"
              onClick={() => start(selectedMinutes)}
              title={`Start a ${selectedMinutes}-minute timer`}
              className="ml-0.5 cursor-pointer rounded bg-accent px-2 py-0.5 text-[11px] font-semibold text-[#0b0d12] transition-colors hover:brightness-110"
            >
              Start
            </button>
          </>
        ) : (
          <>
            <span
              role="timer"
              aria-label={`${paused ? 'Paused. ' : ''}${phase === 'overtime'
                ? `Overtime ${formatTimerClock(overtime)}`
                : `${formatTimerClock(remaining)} remaining of ${timerMinutes} minutes`}`}
              className={cn(
                'min-w-12 px-1 text-center font-mono text-sm tabular-nums',
                phase === 'overtime' || expired ? 'text-amber-300' : 'text-slate-100',
              )}
            >
              {phase === 'overtime' ? `+${formatTimerClock(overtime)}` : formatTimerClock(remaining)}
            </span>
            <span className="text-[10px] text-muted">{timerMinutes}m</span>
            {!expired && (
              <button
                type="button"
                onClick={togglePause}
                title={paused ? 'Resume timer' : 'Pause timer'}
                className={cn(
                  'cursor-pointer rounded border px-1.5 py-0.5 text-[11px] transition-colors',
                  paused ? 'border-accent/50 bg-accent/15 text-accent hover:bg-accent/25'
                    : 'border-panel-border text-slate-200 hover:border-accent/50',
                )}
              >
                {paused ? 'Resume' : 'Pause'}
              </button>
            )}
            <button
              type="button"
              onClick={stop}
              title="Stop timer"
              className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:border-rose-500/60 hover:text-rose-300"
            >
              Stop
            </button>
          </>
        )}
      </div>

      {expired && createPortal(
        <div
          role="alert"
          data-solve-timer-alert
          className="fixed inset-x-4 bottom-[calc(8rem+env(safe-area-inset-bottom))] z-50 rounded-xl border border-amber-500/50 bg-panel p-4 shadow-2xl ring-1 ring-amber-500/20 md:inset-x-auto md:right-6 md:bottom-6 md:w-96"
        >
          <p className="text-sm font-semibold text-amber-300">
            Time&apos;s up — {timerMinutes} minutes
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">{expiredHint}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={keepGoing}
              className="cursor-pointer rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#16120a] transition-colors hover:bg-amber-400"
            >
              Keep going
            </button>
            {leetcodeUrl && (
              <a
                href={leetcodeUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/10"
              >
                Hints / solution ↗
              </a>
            )}
            <button
              type="button"
              onClick={stop}
              className="ml-auto cursor-pointer px-1.5 py-1.5 text-[11px] text-muted transition-colors hover:text-slate-200"
            >
              Stop timer
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
