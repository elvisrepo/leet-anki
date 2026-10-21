'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchAttemptCode, fetchAttemptScene } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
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

const PREVIEW_WIDTH = 480;
const PREVIEW_HEIGHT = 360;
const PREVIEW_GAP = 8;
const PREVIEW_MARGIN = 8;
const MIN_PREVIEW_WIDTH = 320;
const PREVIEW_LINE_LIMIT = 200;
const PREVIEW_MEDIA_QUERY = '(min-width: 768px)';

type PreviewState =
  | { status: 'loading'; attempt: AttemptSnapshotSummary }
  | {
      status: 'ready';
      attempt: AttemptSnapshotSummary;
      code?: string;
      scene?: unknown;
    }
  | { status: 'error'; attempt: AttemptSnapshotSummary; error: string };

interface PreviewPosition {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface LoadResult {
  ok: boolean;
  error?: string;
}

function formatAttemptTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function AttemptPreviewCard({
  kind,
  preview,
  pendingId,
  onLoad,
}: {
  kind: 'code' | 'scene';
  preview: PreviewState;
  pendingId: number | null;
  onLoad: (attempt: AttemptSnapshotSummary) => void;
}) {
  const time = formatAttemptTime(preview.attempt.attemptedAt);
  const codeLines =
    preview.status === 'ready' && preview.code !== undefined
      ? preview.code.replace(/\r\n?/g, '\n').split('\n')
      : [];
  const shownLines = codeLines.slice(0, PREVIEW_LINE_LIMIT);
  const truncated = codeLines.length > PREVIEW_LINE_LIMIT;
  const sceneElements =
    preview.status === 'ready' && preview.scene
      ? ((preview.scene as { elements?: unknown[] }).elements ?? [])
      : [];

  return (
    <div
      role="region"
      aria-label={`${kind === 'code' ? 'Code' : 'Sketch'} preview`}
      className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-panel-border bg-panel shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-panel-border px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-slate-200">
            {formatDisplay(preview.attempt.studyDate)}
            {time && <span className="ml-1 text-[10px] text-muted">· {time}</span>}
          </p>
          <p className="text-[10px] text-muted">
            {OUTCOME_LABEL[preview.attempt.outcome]} ·{' '}
            {kind === 'code' ? 'Python solution' : 'Board sketch'}
          </p>
        </div>
        <button
          type="button"
          data-testid={`${kind}-preview-load`}
          disabled={preview.status !== 'ready' || pendingId !== null}
          onClick={() => onLoad(preview.attempt)}
          className="shrink-0 cursor-pointer rounded border border-panel-border px-2 py-1 text-[10px] font-medium text-slate-300 transition-colors hover:border-accent/60 hover:text-accent disabled:cursor-default disabled:opacity-40"
        >
          {pendingId === preview.attempt.id ? 'Loading…' : 'Load'}
        </button>
      </div>

      {preview.status === 'loading' && (
        <div className="flex min-h-0 flex-1 items-center justify-center gap-2 text-xs text-muted">
          <span
            aria-hidden="true"
            className="h-3 w-3 animate-spin rounded-full border border-panel-border border-t-accent"
          />
          Loading {kind}…
        </div>
      )}
      {preview.status === 'error' && (
        <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-xs text-rose-300">
          {preview.error}
        </div>
      )}
      {preview.status === 'ready' && kind === 'code' && (
        <div className="min-h-0 flex-1 overflow-auto bg-[#0b0d12]">
          <pre className="min-w-max p-3 font-mono text-[11px] leading-[1.65] text-slate-300">
            {shownLines.map((line, index) => (
              <span key={index} className="block whitespace-pre">
                <span className="mr-3 inline-block w-7 select-none text-right text-slate-600">
                  {index + 1}
                </span>
                {line || ' '}
              </span>
            ))}
          </pre>
        </div>
      )}
      {preview.status === 'ready' && kind === 'scene' && (
        <div className="relative min-h-0 flex-1">
          <ExcalidrawCanvas
            key={preview.attempt.id}
            initialElements={sceneElements}
            readOnly
            fitContent
            hideToolbar
          />
        </div>
      )}
      {preview.status === 'ready' && (
        <div className="flex items-center justify-between gap-3 border-t border-panel-border px-3 py-1.5 text-[10px] text-muted">
          <span>
            {kind === 'code' ? `${codeLines.length} line${codeLines.length === 1 ? '' : 's'}` : 'Read-only preview'}
          </span>
          <span>{kind === 'code' && truncated ? `First ${PREVIEW_LINE_LIMIT} lines` : 'Click Load to restore'}</span>
        </div>
      )}
    </div>
  );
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
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewPosition, setPreviewPosition] = useState<PreviewPosition | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewRequestRef = useRef(0);
  const codeCacheRef = useRef(new Map<number, string>());
  const sceneCacheRef = useRef(new Map<number, unknown>());
  const openedByHoverRef = useRef(false);

  const clearTimers = () => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    openTimerRef.current = null;
    closeTimerRef.current = null;
  };

  const clearPreviewTimer = () => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = null;
  };

  const resetPreview = () => {
    clearPreviewTimer();
    previewRequestRef.current += 1;
    setPreview(null);
    setPreviewPosition(null);
  };

  const close = () => {
    clearTimers();
    resetPreview();
    openedByHoverRef.current = false;
    setOpen(false);
    setError('');
  };

  const positionPreview = useCallback(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const maxWidth = Math.min(PREVIEW_WIDTH, viewportWidth - PREVIEW_MARGIN * 2);
    const leftSpace = rect.left - PREVIEW_MARGIN - PREVIEW_GAP;
    const rightSpace = viewportWidth - rect.right - PREVIEW_MARGIN - PREVIEW_GAP;
    const minWidth = Math.min(MIN_PREVIEW_WIDTH, maxWidth);
    let width: number;
    let left: number;
    if (leftSpace >= minWidth) {
      width = Math.min(maxWidth, leftSpace);
      left = rect.left - PREVIEW_GAP - width;
    } else if (rightSpace >= minWidth) {
      width = Math.min(maxWidth, rightSpace);
      left = rect.right + PREVIEW_GAP;
    } else {
      width = maxWidth;
      left = Math.max(PREVIEW_MARGIN, viewportWidth - PREVIEW_MARGIN - width);
    }
    const height = Math.min(PREVIEW_HEIGHT, Math.max(160, window.innerHeight - PREVIEW_MARGIN * 2));
    const top = Math.max(
      PREVIEW_MARGIN,
      Math.min(rect.top, window.innerHeight - height - PREVIEW_MARGIN),
    );
    setPreviewPosition({ top, left, width, height });
  }, []);

  const canPreview = () =>
    typeof window !== 'undefined' && window.matchMedia(PREVIEW_MEDIA_QUERY).matches;

  const showPreview = (attempt: AttemptSnapshotSummary) => {
    if (!canPreview()) return;
    const requestId = previewRequestRef.current + 1;
    previewRequestRef.current = requestId;
    positionPreview();

    if (kind === 'code') {
      const cached = codeCacheRef.current.get(attempt.id);
      if (cached !== undefined) {
        setPreview({ status: 'ready', attempt, code: cached });
        return;
      }
      setPreview({ status: 'loading', attempt });
      void fetchAttemptCode(attempt.id)
        .then((result) => {
          if (result.ok) codeCacheRef.current.set(attempt.id, result.code);
          if (previewRequestRef.current !== requestId) return;
          if (result.ok) setPreview({ status: 'ready', attempt, code: result.code });
          else setPreview({ status: 'error', attempt, error: result.error });
        })
        .catch(() => {
          if (previewRequestRef.current !== requestId) return;
          setPreview({ status: 'error', attempt, error: 'Could not load the code preview.' });
        });
      return;
    }

    const cached = sceneCacheRef.current.get(attempt.id);
    if (cached !== undefined) {
      setPreview({ status: 'ready', attempt, scene: cached });
      return;
    }
    setPreview({ status: 'loading', attempt });
    void fetchAttemptScene(attempt.id)
      .then((result) => {
        if (result.ok) sceneCacheRef.current.set(attempt.id, result.scene);
        if (previewRequestRef.current !== requestId) return;
        if (result.ok) setPreview({ status: 'ready', attempt, scene: result.scene });
        else setPreview({ status: 'error', attempt, error: result.error });
      })
      .catch(() => {
        if (previewRequestRef.current !== requestId) return;
        setPreview({ status: 'error', attempt, error: 'Could not load the sketch preview.' });
      });
  };

  const schedulePreview = (attempt: AttemptSnapshotSummary) => {
    if (!canPreview()) return;
    clearPreviewTimer();
    previewTimerRef.current = setTimeout(() => showPreview(attempt), 160);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      if (previewRef.current?.contains(event.target as Node)) return;
      close();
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
    return () => {
      clearTimers();
      clearPreviewTimer();
    };
  }, []);

  useEffect(() => {
    if (!preview) return;
    const update = () => positionPreview();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [preview, positionPreview]);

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
          ref={menuRef}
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
                onMouseEnter={() => schedulePreview(attempt)}
                onFocus={() => showPreview(attempt)}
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
      {preview &&
        previewPosition &&
        createPortal(
          <div
            ref={previewRef}
            data-testid={`${kind}-attempt-preview`}
            className="fixed z-50 hidden md:flex"
            style={{
              top: previewPosition.top,
              left: previewPosition.left,
              width: previewPosition.width,
              height: previewPosition.height,
            }}
            onMouseEnter={cancelClose}
            onMouseLeave={closeSoon}
          >
            <AttemptPreviewCard
              kind={kind}
              preview={preview}
              pendingId={pendingId}
              onLoad={(attempt) => void select(attempt)}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
