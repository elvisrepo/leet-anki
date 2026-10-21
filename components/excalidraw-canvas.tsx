'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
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

/**
 * Shared dark-theme Excalidraw canvas. Fires onChange only when the drawn
 * elements actually change, and ignores change events until the user has
 * interacted with the canvas — Excalidraw emits a change on mount (empty or
 * re-normalized elements), which would otherwise mark the scene dirty and
 * persist an empty board over the stored one.
 */
export function ExcalidrawCanvas({
  initialElements,
  onChange,
  readOnly = false,
  fitContent = false,
  hideToolbar = false,
}: {
  initialElements: unknown[];
  onChange?: (elements: readonly unknown[]) => void;
  readOnly?: boolean;
  fitContent?: boolean;
  hideToolbar?: boolean;
}) {
  const lastRef = useRef(JSON.stringify(initialElements));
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
        initialData={{ elements: initialElements as never }}
        onChange={(elements) => {
          if (readOnly || !onChange) return;
          const json = JSON.stringify(elements);
          if (json === lastRef.current) return;
          if (!interactedRef.current) return;
          lastRef.current = json;
          onChange(elements);
        }}
      />
    </div>
  );
}
