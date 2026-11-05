'use client';

import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState } from 'react';
import {
  MAX_TUTOR_SOURCE_CHARS,
  buildPythonTutorUrl,
  suggestTutorInvocation,
} from '@/lib/python-tutor';

export function PythonTutorDialog({ code, onClose }: { code: string; onClose: () => void }) {
  const suggested = useMemo(() => suggestTutorInvocation(code), [code]);
  const [invocation, setInvocation] = useState(suggested);
  const [submitted, setSubmitted] = useState(suggested);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  const embed = useMemo(() => buildPythonTutorUrl(code, submitted), [code, submitted]);
  const draft = useMemo(() => buildPythonTutorUrl(code, invocation), [code, invocation]);
  const external = useMemo(
    () => buildPythonTutorUrl(code, submitted, 'visualize.html'),
    [code, submitted],
  );

  const dirty = invocation.trim() !== submitted.trim();
  const loaded = loadedUrl === embed.url;
  const shown = dirty ? draft : embed;
  const error = shown.error;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return createPortal(
    <div
      data-testid="python-tutor-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Python Tutor visualization"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-[min(860px,94dvh)] w-[min(1120px,96vw)] flex-col overflow-hidden rounded-xl border border-panel-border bg-panel shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-panel-border px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100">Python Tutor</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              Step through execution and inspect the stack, heap and references.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {external.url && (
              <a
                href={external.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-panel-border px-2 py-1 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
              >
                Open in new tab ↗
              </a>
            )}
            <button
              type="button"
              data-testid="python-tutor-close"
              aria-label="Close Python Tutor"
              onClick={onClose}
              className="cursor-pointer rounded-md px-2 py-0.5 text-lg leading-none text-muted transition-colors hover:text-slate-200"
            >
              ×
            </button>
          </div>
        </div>

        <div className="border-b border-panel-border px-4 py-3">
          <label
            htmlFor="python-tutor-invocation"
            className="text-[11px] font-medium text-slate-200"
          >
            Run call <span className="font-normal text-muted">(optional)</span>
          </label>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-start">
            <textarea
              id="python-tutor-invocation"
              data-testid="python-tutor-invocation"
              value={invocation}
              onChange={(event) => setInvocation(event.target.value)}
              rows={2}
              spellCheck={false}
              placeholder='e.g. print(Solution().solve([1, 2, 3]))'
              className="min-h-14 w-full min-w-0 resize-y rounded-md border border-panel-border bg-[#0b0d12] px-2.5 py-2 font-mono text-[12px] leading-relaxed text-slate-200 outline-none placeholder:text-muted focus:border-accent/60"
            />
            <button
              type="button"
              data-testid="python-tutor-update"
              onClick={() => setSubmitted(invocation)}
              disabled={!dirty || draft.error !== null}
              className="shrink-0 cursor-pointer rounded-md border border-sky-500/40 px-3 py-1.5 text-[11px] font-medium text-sky-300 transition-colors hover:bg-sky-500/10 disabled:cursor-default disabled:opacity-40"
            >
              {dirty ? 'Update' : 'Visualized'}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            This call is appended after your code so Python Tutor has something to execute. Leave it
            blank if your code already runs itself. The code is sent to pythontutor.com.
          </p>
          {error && <p className="mt-1.5 text-[11px] text-rose-300">{error}</p>}
        </div>

        <div className="relative min-h-0 flex-1 bg-white">
          {embed.url ? (
            <iframe
              data-testid="python-tutor-iframe"
              title="Python Tutor visualization"
              src={embed.url}
              onLoad={() => setLoadedUrl(embed.url)}
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <div className="grid h-full place-items-center p-6 text-center text-[12px] text-slate-300">
              {embed.error ?? 'Nothing to visualize yet.'}
            </div>
          )}
          {embed.url && !loaded && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#0b0d12] text-[12px] text-muted">
              Loading Python Tutor…
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-panel-border px-4 py-2 text-[10.5px] text-muted">
          <span>
            {shown.sourceLength.toLocaleString()}/{MAX_TUTOR_SOURCE_CHARS.toLocaleString()} characters
          </span>
          <span>Runs on pythontutor.com · needs network · 1,000-step cap</span>
        </div>
      </div>
    </div>,
    document.fullscreenElement ?? document.body,
  );
}
