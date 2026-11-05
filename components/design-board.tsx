'use client';

import { useRouter } from 'next/navigation';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { saveBoard, loadLatestBoard, copyBoardDraft } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { cn } from '@/lib/cn';
import { drawingScene } from '@/lib/excalidraw-scene';
import { sceneHasElements } from '@/lib/design';
import { claimDocumentDraftKey } from '@/lib/note-autosave';
import { BoardAutosave, type BoardSaveState } from '@/lib/board-autosave';

const EMPTY_SCENE = drawingScene([]);

export interface DesignBoardHandle {
  flush(): Promise<boolean>;
  loadScene(scene: unknown): Promise<{ ok: boolean; error?: string }>;
}

interface DesignBoardProps {
  problemId: number;
  initialScene: unknown;
  initialVersion?: string;
  className?: string;
  onSceneChange?: (scene: unknown) => void;
  clearSignal?: number;
}

// Remount the session when navigating between problems, including its canvas.
export const DesignBoard = forwardRef<DesignBoardHandle, DesignBoardProps>(function DesignBoard(props, ref) {
  return <BoardSession key={props.problemId} {...props} ref={ref} />;
});

const BoardSession = forwardRef<DesignBoardHandle, DesignBoardProps>(function BoardSession(
  { problemId, initialScene, initialVersion, className = 'h-[560px]', onSceneChange, clearSignal = 0 }, ref,
) {
  const router = useRouter();
  const baseVersion = useRef(initialVersion);
  const [resolving, setResolving] = useState(false);
  const resolvingRef = useRef(false), copyId = useRef<string | null>(null), sceneRef = useRef(initialScene);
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
    let active = true, cleanup = () => {};
    const initialize = async () => {
      let claim: { key: string; release: () => void };
      try { claim = await claimDocumentDraftKey('board', String(problemId), window.sessionStorage, navigator.locks); }
      catch {
        claim = { key: `board:${problemId}:fallback:${crypto.randomUUID()}`, release: () => {} };
        if (active) setState((before) => ({ ...before, localError: 'Could not retain a tab identity for recovery. Keep this page open until saved.' }));
      }
      if (!active) { claim.release(); return; }
      const saver = new BoardAutosave(problemId, (scene, version) => saveBoard({ problemId, scene, version }), (next) => { if (active) setState(next); }, { key: claim.key, version: baseVersion.current });
      saverRef.current = saver;
      const warn = (event: BeforeUnloadEvent) => { if (saver.hasPending()) { event.preventDefault(); event.returnValue = ''; } };
      const flush = () => { void saver.flush(false); };
      const hide = () => { if (document.visibilityState === 'hidden') flush(); };
      window.addEventListener('beforeunload', warn); window.addEventListener('pagehide', flush); window.addEventListener('online', flush); document.addEventListener('visibilitychange', hide);
      cleanup = () => {
        saver.stop(); claim.release();
        window.removeEventListener('beforeunload', warn); window.removeEventListener('pagehide', flush); window.removeEventListener('online', flush); document.removeEventListener('visibilitychange', hide);
      };
      const draft = await saver.restore();
      if (!active) return;
      if (draft) { sceneRef.current = draft.scene; setCanvasScene(draft.scene); onChangeRef.current?.(draft.scene); setRecovered(true); }
      setReady(true);
    };
    void initialize();
    return () => { active = false; cleanup(); };
  }, [problemId]);
  const replaceScene = (scene: unknown) => {
    sceneRef.current = scene; copyId.current = null;
    setCanvasScene(scene);
    setEpoch((n) => n + 1);
    setRecovered(false);
    onChangeRef.current?.(scene);
    saverRef.current?.change(scene);
  };

  useImperativeHandle(ref, () => ({
    flush: async () => !!ready && !resolvingRef.current && (await saverRef.current!.flush()).ok,
    loadScene: async (scene: unknown) => {
      if (!ready || resolvingRef.current) return { ok: false, error: 'The board is still loading.' };
      if (!sceneHasElements(scene)) return { ok: false, error: 'That sketch is empty.' };
      replaceScene(scene);
      return saverRef.current!.flush();
    },
  }));

  useEffect(() => {
    if (!ready || resolvingRef.current || clearSignal === seenClearRef.current) return;
    seenClearRef.current = clearSignal;
    replaceScene(EMPTY_SCENE);
    void saverRef.current?.flush();
    // Clear uses the same durable save path as editing and loading history.
  }, [clearSignal, ready]);

  const loadLatest = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      const latest = await loadLatestBoard(problemId);
      await saverRef.current?.useSaved(latest.version);
      sceneRef.current = latest.scene; setCanvasScene(latest.scene); setEpoch((before) => before + 1); setRecovered(false);
      onChangeRef.current?.(latest.scene);
    } catch { setState((before) => ({ ...before, error: 'Could not load the latest drawing. Your browser draft is retained; try again.' })); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const keepCopy = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      copyId.current ??= crypto.randomUUID();
      const result = await copyBoardDraft({ id: copyId.current, problemId, scene: sceneRef.current });
      if (!result.ok) { setState((before) => ({ ...before, error: result.error })); return; }
      await saverRef.current?.useSaved(baseVersion.current ?? 'absent');
      router.push(`/notes/${result.id}`); router.refresh();
    } catch { setState((before) => ({ ...before, error: 'Could not keep the copy. Your browser drawing is retained; try again.' })); }
    finally { resolvingRef.current = false; setResolving(false); }
  };

  return (
    <div className={cn('relative overflow-hidden rounded-lg border border-panel-border', className)}>
      <div className="h-full min-h-0" inert={resolving}>{ready ? <ExcalidrawCanvas
        key={epoch}
        viewKey={`problem:${problemId}`}
        initialScene={canvasScene}
        onChange={(scene) => {
          if (resolvingRef.current) return;
          sceneRef.current = scene; copyId.current = null; setRecovered(false);
          onChangeRef.current?.(scene);
          saverRef.current?.change(scene);
        }}
      /> : <div className="flex h-full items-center justify-center text-sm text-muted">Checking for unsaved drawing…</div>}</div>
      <div className="absolute top-3 right-3 z-10 flex max-w-[min(24rem,85%)] flex-col items-end gap-1">
        <div role="status" aria-live="polite" className={cn('flex items-center gap-2 rounded-md px-2 py-1 text-[11px]', state.status === 'error' ? 'bg-rose-950 text-rose-200' : 'bg-black/70 text-slate-300')}>
          <span>
            {state.status === 'idle' && 'Board autosaves'}
            {state.status === 'dirty' && (recovered ? 'Unsaved drawing restored' : 'Unsaved changes…')}
            {state.status === 'saving' && 'Saving…'}
            {state.status === 'saved' && 'Saved ✓'}
            {state.status === 'error' && (state.conflict ? 'Drawing conflict · draft kept' : state.error)}
          </span>
          {!state.conflict && (state.status === 'error' || (recovered && state.status === 'dirty')) && <button type="button" onClick={() => { void saverRef.current?.flush(); }} className="cursor-pointer rounded border border-current px-2 py-0.5 hover:bg-white/10">{state.status === 'error' ? 'Retry' : 'Save now'}</button>}
        </div>
        {state.conflict && <section role="alert" aria-label="Drawing save conflict" className="w-full space-y-2 rounded-lg border border-amber-400/40 bg-slate-950 p-3 text-xs text-slate-200"><h3 className="font-semibold text-amber-100">This board changed elsewhere</h3><p>Saving is paused. Load the latest saved drawing to replace your draft, or keep your drawing as a copy in Notes.</p>{state.error && <p className="text-amber-200">{state.error}</p>}<div className="flex flex-wrap gap-2"><button type="button" disabled={resolving} onClick={() => void loadLatest()} className="rounded border border-panel-border px-2 py-1 disabled:opacity-50">Load latest</button><button type="button" disabled={resolving} onClick={() => void keepCopy()} className="rounded bg-accent px-2 py-1 text-white disabled:opacity-50">Keep a copy</button></div></section>}
        {state.localError && <p role="alert" className="rounded bg-amber-950 px-2 py-1 text-[11px] text-amber-200">{state.localError}</p>}
      </div>
    </div>
  );
});
