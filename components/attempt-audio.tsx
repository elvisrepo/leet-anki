'use client';

import { useEffect, useState } from 'react';
import { formatDurationLabel } from '@/lib/solve-timer';

export function AttemptAudio({
  recordingId,
  durationSeconds,
}: {
  recordingId: number;
  durationSeconds: number | null;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        data-testid={`attempt-audio-${recordingId}`}
        onClick={() => setOpen(true)}
        title={
          durationSeconds !== null
            ? `Audio narration · ${formatDurationLabel(durationSeconds)}`
            : 'Audio narration'
        }
        className="cursor-pointer rounded-md border border-panel-border px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
      >
        Audio
      </button>
      {open && (
        <div
          data-testid="attempt-audio-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Attempt audio"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="w-[min(560px,94vw)] overflow-hidden rounded-xl border border-panel-border bg-panel">
            <div className="flex items-center justify-between border-b border-panel-border px-4 py-2.5">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold text-slate-100">Attempt audio</h2>
                {durationSeconds !== null && (
                  <span className="text-xs text-muted">{formatDurationLabel(durationSeconds)}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/recordings/${recordingId}?download=1`}
                  download
                  className="rounded-md border border-panel-border px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
                >
                  Download
                </a>
                <button
                  type="button"
                  aria-label="Close audio"
                  onClick={() => setOpen(false)}
                  className="cursor-pointer rounded-md px-2 py-0.5 text-lg leading-none text-muted transition-colors hover:text-slate-200"
                >
                  ×
                </button>
              </div>
            </div>
            <div className="p-4">
              <audio
                data-testid="attempt-audio-player"
                controls
                preload="metadata"
                src={`/api/recordings/${recordingId}`}
                className="w-full"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
