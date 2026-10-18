'use client';

import { useRef } from 'react';
import dynamic from 'next/dynamic';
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
}: {
  initialElements: unknown[];
  onChange?: (elements: readonly unknown[]) => void;
  readOnly?: boolean;
}) {
  const lastRef = useRef(JSON.stringify(initialElements));
  const interactedRef = useRef(false);

  return (
    <div
      className="h-full w-full"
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
