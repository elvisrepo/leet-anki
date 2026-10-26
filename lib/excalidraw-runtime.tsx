// Standalone browser entry, prepared with esbuild. This React root owns only
// the canvas; it exchanges plain props/callbacks with the application's root.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawProps } from '@excalidraw/excalidraw/types';

export { exportToBlob, getCommonBounds, restoreElements } from '@excalidraw/excalidraw';
export function mountCanvas(container: HTMLElement, props: ExcalidrawProps) {
  const root = createRoot(container);
  const render = (next: ExcalidrawProps) => root.render(createElement(Excalidraw, next));
  render(props);
  return { update: render, unmount: () => root.unmount() };
}
