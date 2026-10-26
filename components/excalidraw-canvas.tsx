'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { drawingScene, readDrawingScene, type DrawingScene } from '@/lib/excalidraw-scene';
import { loadExcalidraw } from '@/lib/load-excalidraw';

function PreparedCanvas(props: ExcalidrawProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof import('@/lib/excalidraw-runtime').mountCanvas> | null>(null);
  const latest = useRef(props);
  const [status, setStatus] = useState('Loading board…');
  useEffect(() => { latest.current = props; instance.current?.update(props); }, [props]);
  useEffect(() => {
    let stopped = false;
    void loadExcalidraw().then((runtime) => {
      if (stopped || !container.current) return;
      instance.current = runtime.mountCanvas(container.current, latest.current);
      setStatus('');
    }).catch(() => { if (!stopped) setStatus('Could not load board. Reload to try again.'); });
    return () => {
      stopped = true;
      const mounted = instance.current; instance.current = null;
      // A separate root must unmount outside the parent's React commit.
      if (mounted) queueMicrotask(() => mounted.unmount());
    };
  }, []);
  return <><div ref={container} className="h-full w-full" />{status && <div role="status" className="absolute inset-0 flex items-center justify-center text-sm text-muted">{status}</div>}</>;
}

/**
 * Shared dark-theme Excalidraw canvas. Fires onChange only when the drawn
 * elements or embedded files actually change, and ignores change events until the user has
 * interacted with the canvas — Excalidraw emits a change on mount (empty or
 * re-normalized elements), which would otherwise mark the scene dirty and
 * persist an empty board over the stored one.
 */
export function ExcalidrawCanvas({
  initialScene,
  onChange,
  readOnly = false,
  fitContent = false,
  hideToolbar = false,
}: {
  initialScene: unknown;
  onChange?: (scene: DrawingScene) => void;
  readOnly?: boolean;
  fitContent?: boolean;
  hideToolbar?: boolean;
}) {
  const initial = useMemo(() => readDrawingScene(initialScene), [initialScene]);
  const lastRef = useRef(JSON.stringify(initial));
  const interactedRef = useRef(false);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);

  useEffect(() => {
    if (!fitContent || !api) return;
    let frame = 0;
    let attempts = 0;
    const fit = () => {
      const state = api.getAppState();
      if ((state.width < 50 || state.height < 50) && attempts < 20) {
        attempts += 1;
        frame = requestAnimationFrame(fit);
        return;
      }
      const elements = api.getSceneElements();
      if (elements.length > 0) {
        api.scrollToContent(elements, { fitToContent: true, animate: false });
      }
    };
    frame = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(frame);
  }, [api, fitContent]);

  return (
    <div
      className={hideToolbar ? 'relative h-full w-full [&_.App-toolbar]:hidden' : 'relative h-full w-full'}
      onPointerDownCapture={() => {
        interactedRef.current = true;
      }}
      onKeyDownCapture={() => {
        interactedRef.current = true;
      }}
    >
      <PreparedCanvas
        theme="dark"
        viewModeEnabled={readOnly}
        excalidrawAPI={setApi}
        initialData={{ elements: initial.elements as never, files: initial.files }}
        onChange={(elements, _appState, files) => {
          if (readOnly || !onChange) return;
          const scene = drawingScene(elements, files);
          const json = JSON.stringify(scene);
          if (json === lastRef.current) return;
          if (!interactedRef.current) return;
          lastRef.current = json;
          onChange(scene);
        }}
      />
    </div>
  );
}
