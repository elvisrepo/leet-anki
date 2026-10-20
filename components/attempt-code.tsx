'use client';

import { useEffect, useState } from 'react';
import { fetchAttemptCode } from '@/app/actions';

export function AttemptCode({ attemptId }: { attemptId: number }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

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
    if (code !== null || loading) return;
    setLoading(true);
    setError('');
    void fetchAttemptCode(attemptId).then((res) => {
      setLoading(false);
      if (res.ok) setCode(res.code);
      else setError(res.error);
    });
  };

  const copy = () => {
    if (code === null) return;
    navigator.clipboard.writeText(code).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => {},
    );
  };

  return (
    <>
      <button
        type="button"
        data-testid={`attempt-code-${attemptId}`}
        onClick={openModal}
        className="cursor-pointer rounded-md border border-panel-border px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
      >
        Code
      </button>
      {open && (
        <div
          data-testid="attempt-code-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Attempt solution"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="flex h-[min(720px,85vh)] w-[min(1000px,94vw)] flex-col overflow-hidden rounded-xl border border-panel-border bg-panel">
            <div className="flex items-center justify-between border-b border-panel-border px-4 py-2.5">
              <h2 className="text-sm font-semibold text-slate-100">Attempt solution</h2>
              <div className="flex items-center gap-2">
                {code !== null && (
                  <button
                    type="button"
                    onClick={copy}
                    className="cursor-pointer rounded-md border border-panel-border px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close solution"
                  onClick={() => setOpen(false)}
                  className="cursor-pointer rounded-md px-2 py-0.5 text-lg leading-none text-muted transition-colors hover:text-slate-200"
                >
                  ×
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-4">
              {loading && (
                <p className="flex h-full items-center justify-center text-sm text-muted">
                  Loading solution…
                </p>
              )}
              {!loading && error && (
                <p className="flex h-full items-center justify-center text-sm text-rose-400">
                  {error}
                </p>
              )}
              {!loading && !error && code !== null && (
                <pre className="w-max min-w-full rounded-lg border border-panel-border bg-[#0b0d12] p-4 font-mono text-[12.5px] leading-relaxed text-slate-200">
                  <code>{code}</code>
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
