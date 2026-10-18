'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { saveBoard } from '@/app/actions';
import '@excalidraw/excalidraw/index.css';

const Excalidraw = dynamic(
  () => import('@excalidraw/excalidraw').then((mod) => mod.Excalidraw),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-muted">
        Loading board…
      </div>
    ),
  },
);

export function DesignBoard({
  problemId,
  initialScene,
}: {
  problemId: number;
  initialScene: unknown;
}) {
  const [status, setStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef<string>(
    JSON.stringify((initialScene as { elements?: unknown } | null)?.elements ?? []),
  );
  const pendingRef = useRef<unknown | null>(null);

  const flush = () => {
    const scene = pendingRef.current;
    if (!scene) return;
    pendingRef.current = null;
    setStatus('saving');
    void saveBoard({ problemId, scene }).then((res) => {
      setStatus(res.ok ? 'saved' : 'error');
    });
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initialElements = (initialScene as { elements?: unknown } | null)?.elements ?? [];

  return (
    <div className="relative h-[560px] overflow-hidden rounded-lg border border-panel-border">
      <Excalidraw
        theme="dark"
        initialData={{
          elements: initialElements as never,
        }}
        onChange={(elements) => {
          const json = JSON.stringify(elements);
          if (json === lastSavedRef.current) return;
          lastSavedRef.current = json;
          pendingRef.current = {
            type: 'excalidraw',
            version: 2,
            source: 'leetanki',
            elements,
          };
          setStatus('dirty');
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(flush, 1500);
        }}
      />
      <span
        className={`pointer-events-none absolute top-3 right-3 z-10 rounded-md px-2 py-1 text-[11px] ${
          status === 'error' ? 'bg-rose-500/20 text-rose-300' : 'bg-black/40 text-slate-300'
        }`}
      >
        {status === 'idle' && 'Board autosaves'}
        {status === 'dirty' && 'Unsaved changes…'}
        {status === 'saving' && 'Saving…'}
        {status === 'saved' && 'Saved ✓'}
        {status === 'error' && 'Save failed — will retry on next change'}
      </span>
    </div>
  );
}
