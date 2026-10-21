'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { saveBoard } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { cn } from '@/lib/cn';
import { sceneHasElements } from '@/lib/design';

const EMPTY_SCENE = { type: 'excalidraw', version: 2, source: 'leetanki', elements: [] };

export interface DesignBoardHandle {
  loadScene(scene: unknown): Promise<{ ok: boolean; error?: string }>;
}

interface DesignBoardProps {
  problemId: number;
  initialScene: unknown;
  className?: string;
  onSceneChange?: (scene: unknown) => void;
  clearSignal?: number;
}

export const DesignBoard = forwardRef<DesignBoardHandle, DesignBoardProps>(function DesignBoard(
  {
    problemId,
    initialScene,
    className = 'h-[560px]',
    onSceneChange,
    clearSignal = 0,
  },
  ref,
) {
  const initialElements =
    ((initialScene as { elements?: unknown } | null)?.elements ?? []) as unknown[];
  const [status, setStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const [canvasElements, setCanvasElements] = useState<unknown[]>(initialElements);
  const [epoch, setEpoch] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<unknown | null>(null);
  const seenClearRef = useRef(clearSignal);

  const flush = () => {
    const scene = pendingRef.current;
    if (!scene) return;
    pendingRef.current = null;
    setStatus('saving');
    void saveBoard({ problemId, scene }).then((res) => {
      setStatus(res.ok ? 'saved' : 'error');
    });
  };

  useImperativeHandle(ref, () => ({
    loadScene: async (scene: unknown) => {
      if (!sceneHasElements(scene)) {
        return { ok: false, error: 'That sketch is empty.' };
      }
      const elements = (scene as { elements: unknown[] }).elements;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      pendingRef.current = null;
      setCanvasElements(elements);
      setEpoch((n) => n + 1);
      setStatus('saving');
      onSceneChange?.(scene);
      const result = await saveBoard({ problemId, scene });
      setStatus(result.ok ? 'saved' : 'error');
      return { ok: true };
    },
  }));

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (clearSignal === seenClearRef.current) return;
    seenClearRef.current = clearSignal;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
    setCanvasElements([]);
    onSceneChange?.(null);
    setEpoch((e) => e + 1);
    setStatus('saving');
    void saveBoard({ problemId, scene: EMPTY_SCENE }).then((res) => {
      setStatus(res.ok ? 'saved' : 'error');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearSignal, problemId]);

  return (
    <div className={cn('relative overflow-hidden rounded-lg border border-panel-border', className)}>
      <ExcalidrawCanvas
        key={epoch}
        initialElements={canvasElements}
        onChange={(elements) => {
          const scene = {
            type: 'excalidraw',
            version: 2,
            source: 'leetanki',
            elements,
          };
          pendingRef.current = scene;
          onSceneChange?.(scene);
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
});
