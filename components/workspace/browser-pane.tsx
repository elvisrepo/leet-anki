'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DockviewApi } from 'dockview-react';
type Bounds = { x: number; y: number; width: number; height: number };
declare global {
  interface Window {
    workspaceBrowser?: {
      openGoogleEditor(url: string): Promise<{ ok: boolean; error?: string }>;
      openGoogleExternal(url: string): Promise<{ ok: boolean; error?: string }>;
      claim(token: string): Promise<{ visible: boolean }>;
      update(token: string, opened: boolean, bounds: Bounds | null): Promise<{ visible: boolean }>;
      release(token: string): Promise<{ visible: boolean }>;
      onAction(callback: (action: 'open' | 'toggle') => void): () => void;
    };
  }
}
const subscribe = () => () => {};
export function useDesktopBrowser() { return useSyncExternalStore(subscribe, () => !!window.workspaceBrowser, () => false); }
export function BrowserPane() {
  const desktop = useDesktopBrowser();
  return <div data-native-browser-slot className="h-full min-h-0 w-full bg-[#0b0d12]">{!desktop && <p className="p-4 text-sm text-muted">Open LeetAnki Desktop to use the browser pane.</p>}</div>;
}
/** One native browser follows the visible Dockview slot; moving tabs never reloads a website. */
export function BrowserDockController({ api, scope, onOpen, onClose }: { api: DockviewApi | null; scope: string; onOpen(): void; onClose(): void }) {
  const actions = useRef({ onOpen, onClose });
  useEffect(() => { actions.current = { onOpen, onClose }; });
  const [error, setError] = useState('');
  useEffect(() => {
    const bridge = window.workspaceBrowser;
    if (!api || !bridge) return;
    const token = `${scope}:${crypto.randomUUID()}`;
    let stopped = false, ready = false, pointer = false, frame = 0, signature = '';
    const fail = () => { if (!stopped) setError('Browser pane connection failed. Restart LeetAnki Desktop to reconnect.'); };
    const unsubscribe = bridge.onAction(action => {
      if (action === 'toggle' && api.getPanel('browser')?.api.isVisible) actions.current.onClose();
      else actions.current.onOpen();
    });
    void bridge.claim(token).then(state => {
      if (stopped) return;
      // Carry the existing desktop browser into the workspace on entry.
      if (state.visible && !api.getPanel('browser')) actions.current.onOpen();
      ready = true;
    }).catch(fail);
    const down = (event: PointerEvent) => {
      if ((event.target as Element)?.closest('.dv-tab, .dv-tabs-and-actions-container, .dv-sash, [role=separator]')) pointer = true;
    };
    const up = () => { pointer = false; };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', up);
    const measure = () => {
      if (stopped) return;
      if (ready) {
        const panel = api.getPanel('browser'), slot = document.querySelector<HTMLElement>('[data-native-browser-slot]');
        let bounds: Bounds | null = null;
        if (panel?.api.isVisible && slot && !pointer && !document.hidden && !document.querySelector('dialog[open], [role=dialog], [aria-label="Study context"], [data-expanded-drawing=true], [data-workspace-menu][open]') && !slot.closest('[inert], [hidden]') && slot.checkVisibility()) {
          const rect = slot.getBoundingClientRect();
          const x = Math.max(0, rect.left), y = Math.max(0, rect.top);
          bounds = { x, y, width: Math.max(0, Math.min(innerWidth, rect.right) - x), height: Math.max(0, Math.min(innerHeight, rect.bottom) - y) };
        }
        const next = JSON.stringify([!!panel, bounds]);
        if (signature !== next) { signature = next; void bridge.update(token, !!panel, bounds).catch(fail); }
      }
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    return () => {
      stopped = true; cancelAnimationFrame(frame); unsubscribe();
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('blur', up);
      void bridge.release(token).catch(() => {});
    };
  }, [api, scope]);
  return error ? <p role="alert" className="px-3 py-1 text-xs text-amber-200">{error}</p> : null;
}
