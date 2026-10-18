'use client';

import { useEffect, useState } from 'react';
import { fetchAttemptScene } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';

export function AttemptSketch({ attemptId }: { attemptId: number }) {
  const [open, setOpen] = useState(false);
  const [scene, setScene] = useState<{ elements?: unknown[] } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const openModal = () => {
    setOpen(true);
    if (scene || loading) return;
    setLoading(true);
    setError('');
    void fetchAttemptScene(attemptId).then((res) => {
      setLoading(false);
      if (res.ok) setScene(res.scene as { elements?: unknown[] });
      else setError(res.error);
    });
  };

  return (
    <>
      <button
        type="button"
        data-testid={`attempt-sketch-${attemptId}`}
        onClick={openModal}
        className="cursor-pointer rounded-md border border-panel-border px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
      >
        Sketch
      </button>
      {open && (
        <div
          data-testid="attempt-sketch-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="flex h-[min(720px,85vh)] w-[min(1100px,94vw)] flex-col overflow-hidden rounded-xl border border-panel-border bg-panel">
            <div className="flex items-center justify-between border-b border-panel-border px-4 py-2.5">
              <h2 className="text-sm font-semibold text-slate-100">Attempt sketch</h2>
              <button
                type="button"
                aria-label="Close sketch"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-md px-2 py-0.5 text-lg leading-none text-muted transition-colors hover:text-slate-200"
              >
                ×
              </button>
            </div>
            <div className="relative min-h-0 flex-1">
              {loading && (
                <p className="flex h-full items-center justify-center text-sm text-muted">
                  Loading sketch…
                </p>
              )}
              {!loading && error && (
                <p className="flex h-full items-center justify-center text-sm text-rose-400">
                  {error}
                </p>
              )}
              {!loading && !error && scene && (
                <ExcalidrawCanvas
                  initialElements={(scene.elements ?? []) as unknown[]}
                  readOnly
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
