'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { saveBoard } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { cn } from '@/lib/cn';
import { drawingScene } from '@/lib/excalidraw-scene';
import { sceneHasElements } from '@/lib/design';
import { BoardAutosave, type BoardSaveState } from '@/lib/board-autosave';

const EMPTY_SCENE = drawingScene([]);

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

// Remount the session when navigating between problems, including its canvas.
export const DesignBoard = forwardRef<DesignBoardHandle, DesignBoardProps>(function DesignBoard(props, ref) {
  return <BoardSession key={props.problemId} {...props} ref={ref} />;
});

const BoardSession = forwardRef<DesignBoardHandle, DesignBoardProps>(function BoardSession(
  { problemId, initialScene, className = 'h-[560px]', onSceneChange, clearSignal = 0 }, ref,
) {
  const [state, setState] = useState<BoardSaveState>({ status: 'idle' });
  const [canvasScene, setCanvasScene] = useState(initialScene);
  const [ready, setReady] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const saverRef = useRef<BoardAutosave | null>(null);
  const onChangeRef = useRef(onSceneChange);
  useEffect(() => { onChangeRef.current = onSceneChange; }, [onSceneChange]);
  const seenClearRef = useRef(clearSignal);

  useEffect(() => {
    let active = true;
    const saver = new BoardAutosave(problemId, (scene) => saveBoard({ problemId, scene }), setState);
    saverRef.current = saver;
    void saver.restore().then((draft) => {
      if (!active) return;
      if (draft) {
        setCanvasScene(draft.scene);
        onChangeRef.current?.(draft.scene);
        setRecovered(true);
      }
      setReady(true);
    });
    const warn = (event: BeforeUnloadEvent) => {
      if (saver.hasPending()) { event.preventDefault(); event.returnValue = ''; }
    };
    const flush = () => { void saver.flush(); };
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', hide);
    return () => {
      active = false;
      saver.stop();
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [problemId]);

  const replaceScene = (scene: unknown) => {
    setCanvasScene(scene);
    setEpoch((n) => n + 1);
    setRecovered(false);
    onChangeRef.current?.(scene);
    saverRef.current?.change(scene);
  };

  useImperativeHandle(ref, () => ({
    loadScene: async (scene: unknown) => {
      if (!ready) return { ok: false, error: 'The board is still loading.' };
      if (!sceneHasElements(scene)) return { ok: false, error: 'That sketch is empty.' };
      replaceScene(scene);
      return saverRef.current!.flush();
    },
  }));

  useEffect(() => {
    if (!ready || clearSignal === seenClearRef.current) return;
    seenClearRef.current = clearSignal;
    replaceScene(EMPTY_SCENE);
    void saverRef.current?.flush();
    // Clear uses the same durable save path as editing and loading history.
  }, [clearSignal, ready]);

  return (
    <div className={cn('relative overflow-hidden rounded-lg border border-panel-border', className)}>
      {ready ? <ExcalidrawCanvas
        key={epoch}
        initialScene={canvasScene}
        onChange={(scene) => {
          onChangeRef.current?.(scene);
          saverRef.current?.change(scene);
        }}
      /> : <div className="flex h-full items-center justify-center text-sm text-muted">Checking for unsaved drawing…</div>}
      <div className="absolute top-3 right-3 z-10 flex max-w-[min(24rem,85%)] flex-col items-end gap-1">
        <div role="status" aria-live="polite" className={cn('flex items-center gap-2 rounded-md px-2 py-1 text-[11px]', state.status === 'error' ? 'bg-rose-950 text-rose-200' : 'bg-black/70 text-slate-300')}>
          <span>
            {state.status === 'idle' && 'Board autosaves'}
            {state.status === 'dirty' && (recovered ? 'Unsaved drawing restored' : 'Unsaved changes…')}
            {state.status === 'saving' && 'Saving…'}
            {state.status === 'saved' && 'Saved ✓'}
            {state.status === 'error' && state.error}
          </span>
          {(state.status === 'error' || (recovered && state.status === 'dirty')) && <button type="button" onClick={() => { void saverRef.current?.flush(); }} className="cursor-pointer rounded border border-current px-2 py-0.5 hover:bg-white/10">{state.status === 'error' ? 'Retry' : 'Save now'}</button>}
        </div>
        {state.localError && <p role="alert" className="rounded bg-amber-950 px-2 py-1 text-[11px] text-amber-200">{state.localError}</p>}
      </div>
    </div>
  );
});
