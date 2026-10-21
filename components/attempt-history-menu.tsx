'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { AttemptSnapshotSummary } from '@/lib/attempts';
import { formatDisplay } from '@/lib/dates';
import type { Outcome } from '@/lib/db/schema';

const OUTCOME_LABEL: Record<Outcome, string> = {
  independent: 'Independent',
  hints: 'With hints',
  solution: 'Needed solution',
  fail: 'Failed review',
};

const OUTCOME_DOT: Record<Outcome, string> = {
  independent: 'bg-emerald-400',
  hints: 'bg-amber-400',
  solution: 'bg-rose-400',
  fail: 'bg-red-500',
};

function formatAttemptTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

interface LoadResult {
  ok: boolean;
  error?: string;
}

export function AttemptHistoryMenu({
  attempts,
  kind,
  label,
  disabled = false,
  onLoad,
  onReset,
}: {
  attempts: AttemptSnapshotSummary[];
  kind: 'code' | 'scene';
  label: string;
  disabled?: boolean;
  onLoad: (attempt: AttemptSnapshotSummary) => Promise<LoadResult>;
  onReset?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedByHoverRef = useRef(false);

  const clearTimers = () => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    openTimerRef.current = null;
    closeTimerRef.current = null;
  };

  const close = () => {
    clearTimers();
    openedByHoverRef.current = false;
    setOpen(false);
    setError('');
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const cancelClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };

  const openSoon = () => {
    if (disabled) return;
    cancelClose();
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (open) return;
    openTimerRef.current = setTimeout(() => {
      openedByHoverRef.current = true;
      setOpen(true);
    }, 140);
  };

  const closeSoon = () => {
    if (!openedByHoverRef.current) return;
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    closeTimerRef.current = setTimeout(close, 180);
  };

  const toggle = () => {
    if (disabled) return;
    clearTimers();
    if (open && !openedByHoverRef.current) {
      close();
      return;
    }
    openedByHoverRef.current = false;
    setOpen(true);
  };

  const select = async (attempt: AttemptSnapshotSummary) => {
    if (pendingId !== null) return;
    clearTimers();
    setPendingId(attempt.id);
    setError('');
    try {
      const result = await onLoad(attempt);
      if (result.ok) {
        close();
      } else if (result.error) {
        setError(result.error);
      } else {
        close();
      }
    } catch {
      setError('Could not load that snapshot.');
    } finally {
      setPendingId(null);
    }
  };

  const reset = () => {
    clearTimers();
    close();
    onReset?.();
  };

  const available = attempts.filter((attempt) =>
    kind === 'code' ? attempt.hasCode : attempt.hasScene,
  );
  const noun = kind === 'code' ? 'code' : 'sketch';
  const heading = kind === 'code' ? 'Past attempts' : 'Past sketches';
  const title =
    kind === 'code'
      ? 'Load starter code or the code from a previous attempt'
      : 'Load the sketch from a previous attempt';
  const empty = `No attempts with saved ${noun} yet.`;

  return (
    <div
      ref={rootRef}
      className="relative"
      onMouseEnter={openSoon}
      onMouseLeave={closeSoon}
    >
      <button
        ref={triggerRef}
        type="button"
        data-testid={`${kind}-history-button`}
        disabled={disabled}
        onClick={toggle}
        aria-expanded={open}
        aria-label={title}
        title={title}
        className="flex cursor-pointer items-center gap-1 rounded border border-panel-border px-1.5 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent/60 hover:text-accent disabled:cursor-default disabled:opacity-40"
      >
        {label}
        <span aria-hidden="true" className="text-[9px] opacity-70">
          ▾
        </span>
      </button>
      {open && (
        <div
          data-testid={`${kind}-history-menu`}
          role="group"
          aria-label={title}
          onMouseEnter={cancelClose}
          className="absolute top-full right-0 z-40 mt-1 max-h-[min(22rem,70vh)] w-64 max-w-[calc(100vw-2rem)] overflow-auto rounded-lg border border-panel-border bg-panel p-1 shadow-2xl"
        >
          {onReset && (
            <button
              type="button"
              onClick={reset}
              className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-300 transition-colors hover:bg-white/5"
            >
              <span className="flex-1">
                <span className="block text-slate-200">Starter code</span>
                <span className="block text-[10px] text-muted">Reset to the starter template</span>
              </span>
              <span className="text-[10px] text-muted">Reset</span>
            </button>
          )}
          {onReset && <div className="my-1 border-t border-panel-border" />}
          <p className="px-2 py-1 text-[10px] font-semibold tracking-wide text-muted uppercase">
            {heading}
          </p>
          {available.length === 0 ? (
            <p className="px-2 py-2 text-[11px] leading-relaxed text-muted">{empty}</p>
          ) : (
            available.map((attempt) => (
              <button
                key={attempt.id}
                type="button"
                data-testid={`${kind}-history-attempt-${attempt.id}`}
                disabled={pendingId !== null}
                onClick={() => void select(attempt)}
                className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left transition-colors hover:bg-white/5 disabled:cursor-default disabled:opacity-50"
              >
                <span
                  aria-hidden="true"
                  className={cn('h-1.5 w-1.5 shrink-0 rounded-full', OUTCOME_DOT[attempt.outcome])}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs text-slate-200">
                    {formatDisplay(attempt.studyDate)}
                    {formatAttemptTime(attempt.attemptedAt) && (
                      <span className="ml-1 text-[10px] text-muted">
                        · {formatAttemptTime(attempt.attemptedAt)}
                      </span>
                    )}
                  </span>
                  <span className="block text-[10px] text-muted">
                    {OUTCOME_LABEL[attempt.outcome]}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-muted">
                  {pendingId === attempt.id ? 'Loading…' : 'Load'}
                </span>
              </button>
            ))
          )}
          {error && (
            <p className="px-2 py-1.5 text-[10px] leading-relaxed text-rose-300">{error}</p>
          )}
          <p className="border-t border-panel-border px-2 py-1.5 text-[10px] leading-relaxed text-muted">
            Snapshots are saved when you log an attempt.
          </p>
        </div>
      )}
    </div>
  );
}
