// Standalone browser entry, prepared with esbuild. This React root owns only
// the canvas; it exchanges plain props/callbacks with the application's root.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';

function guardFreehandRelease(api: ExcalidrawImperativeAPI) {
  let lastContact: PointerEvent | null = null;
  const finish = () => {
    if (!lastContact) return;
    const { pointerId, pointerType, isPrimary, clientX, clientY, pressure } = lastContact;
    lastContact = null;
    // Excalidraw's release handler appends an endpoint. Use the last point
    // drawn in contact so a hover or a click in another pane adds no line.
    window.dispatchEvent(new PointerEvent('pointerup', {
      pointerId, pointerType, isPrimary, clientX, clientY, pressure, button: 0, buttons: 0,
    }));
  };
  const move = (event: PointerEvent) => {
    if (lastContact?.pointerId !== event.pointerId) return;
    if (event.buttons & 1) lastContact = event;
    else finish();
  };
  const cancelled = (event: PointerEvent) => {
    if (lastContact?.pointerId === event.pointerId) finish();
  };
  const visibility = () => { if (document.hidden) finish(); };
  const offDown = api.onPointerDown((tool, _state, event) => {
    if (tool.type === 'freedraw' && event.button === 0) lastContact = event.nativeEvent;
  });
  const offUp = api.onPointerUp(() => { lastContact = null; });
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointercancel', cancelled, true);
  window.addEventListener('lostpointercapture', cancelled, true);
  window.addEventListener('blur', finish);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    finish();
    offDown();
    offUp();
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointercancel', cancelled, true);
    window.removeEventListener('lostpointercapture', cancelled, true);
    window.removeEventListener('blur', finish);
    document.removeEventListener('visibilitychange', visibility);
  };
}

export { exportToBlob, getCommonBounds, restoreElements } from '@excalidraw/excalidraw';
export function mountCanvas(container: HTMLElement, props: ExcalidrawProps) {
  const root = createRoot(container);
  let cleanup: (() => void) | undefined;
  let latest = props;
  const excalidrawAPI = (api: ExcalidrawImperativeAPI) => {
    cleanup?.();
    cleanup = guardFreehandRelease(api);
    latest.excalidrawAPI?.(api);
  };
  const render = (next: ExcalidrawProps) => {
    latest = next;
    root.render(createElement(Excalidraw, { ...next, excalidrawAPI }));
  };
  render(props);
  return {
    update: render,
    unmount: () => { cleanup?.(); root.unmount(); },
  };
}
