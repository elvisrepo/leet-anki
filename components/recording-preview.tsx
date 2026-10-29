'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDurationLabel } from '@/lib/solve-timer';

/** Local draft playback uses a full player; native controls do not fit in a thumbnail. */
export function RecordingPreview({ src, durationSeconds }: { src: string; durationSeconds: number }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" data-testid="video-preview-button" onClick={() => setOpen(true)} className="cursor-pointer rounded border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent hover:bg-accent/20">
      ▶ Preview · {formatDurationLabel(durationSeconds)}
    </button>
    {open && <PreviewPlayer src={src} durationSeconds={durationSeconds} onClose={close} />}
  </>;
}

function PreviewPlayer({ src, durationSeconds, onClose }: { src: string; durationSeconds: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const element = dialog.current!, player = video.current;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    return () => {
      player?.pause();
      element.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={dialog} aria-label="Recording preview" data-testid="video-preview-dialog"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className="m-auto max-h-[94dvh] w-[min(1400px,96vw)] overflow-y-auto rounded-xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl backdrop:bg-black/70">
    <header className="flex items-center justify-between gap-3 border-b border-panel-border px-4 py-3">
      <div className="flex items-baseline gap-2"><h2 className="text-sm font-semibold">Recording preview</h2><span className="text-xs text-muted">{formatDurationLabel(durationSeconds)}</span></div>
      <button type="button" onClick={onClose} aria-label="Close recording preview" className="cursor-pointer rounded px-2 py-1 text-lg text-muted hover:text-white">×</button>
    </header>
    <div className="space-y-3 p-4">
      <video ref={video} data-testid="video-preview" aria-label="Recording preview player" controls playsInline preload="auto" src={src}
        onError={() => setError(true)} className="block aspect-video max-h-[72dvh] w-full rounded-lg bg-black object-contain" />
      {error && <p role="alert" className="text-xs text-rose-300">Could not play this recording in the browser.</p>}
      <p className="text-xs text-muted">Log the attempt to save this recording. Closing the preview keeps your recording ready.</p>
    </div>
  </dialog>;
}
