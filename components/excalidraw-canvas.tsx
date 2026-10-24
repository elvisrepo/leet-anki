'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
import { drawingScene, readDrawingScene, type DrawingScene } from '@/lib/excalidraw-scene';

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
      className={hideToolbar ? 'h-full w-full [&_.App-toolbar]:hidden' : 'h-full w-full'}
      onPointerDownCapture={() => {
        interactedRef.current = true;
      }}
      onKeyDownCapture={() => {
        interactedRef.current = true;
      }}
    >
      <Excalidraw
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
