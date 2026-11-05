'use client';
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
const STEPS = [75, 100, 125, 150, 175, 200];
const EVENT = 'leetanki:notebook-zoom';
const Context = createContext({ scope: 'notebook', percent: 100, set: (value: number | null) => { void value; } });
function subscribe(listener: () => void) { window.addEventListener(EVENT, listener); window.addEventListener('storage', listener); return () => { window.removeEventListener(EVENT, listener); window.removeEventListener('storage', listener); }; }
const empty = () => null;
function usePreference(key: string) {
  const get = useCallback(() => { try { const raw = localStorage.getItem(key); const n = raw === null ? null : Number(raw); return n !== null && STEPS.includes(n) ? n : null; } catch { return null; } }, [key]);
  const value = useSyncExternalStore(subscribe, get, empty);
  const set = useCallback((value: number | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, String(value)); window.dispatchEvent(new Event(EVENT)); } catch { /* Optional device preference; content saving is independent. */ } }, [key]);
  return [value, set] as const;
}
export function NotebookZoomProvider({ scope, children }: { scope?: string; children: ReactNode }) {
  const path = usePathname(), key = scope ?? path;
  const [value, set] = usePreference(`leetanki:notebook-zoom:${key}`);
  const context = useMemo(() => ({ scope: key, percent: value ?? 100, set }), [key, value, set]);
  return <Context.Provider value={context}>{children}</Context.Provider>;
}
export function NotebookPaneZoom() {
  const { percent, set } = useContext(Context);
  return <div role="group" aria-label="Notebook reading zoom" className="flex flex-wrap items-center justify-end gap-1 text-[11px] text-muted"><span className="mr-2" title="Scales text and code in this notebook. Drawings keep their own canvas zoom.">Notebook zoom</span><button type="button" aria-label="Decrease notebook zoom" disabled={percent === 75} onClick={() => set(Math.max(75, percent - 25))} className="rounded border border-panel-border px-2 py-1 disabled:opacity-30">−</button><button type="button" aria-label="Reset notebook zoom" title="Reset notebook to 100%" onClick={() => set(100)} className="min-w-12 rounded px-1 py-1 text-accent tabular-nums">{percent}%</button><button type="button" aria-label="Increase notebook zoom" disabled={percent === 200} onClick={() => set(Math.min(200, percent + 25))} className="rounded border border-panel-border px-2 py-1 disabled:opacity-30">＋</button></div>;
}
export function useBlockZoom(id: string) {
  const pane = useContext(Context), [override, set] = usePreference(`leetanki:block-zoom:${pane.scope}:${id}`);
  return { percent: override ?? pane.percent, override, panePercent: pane.percent, set };
}
export function BlockZoom({ index, zoom }: { index: number; zoom: ReturnType<typeof useBlockZoom> }) {
  return <label className="flex items-center gap-1 text-[10px] text-muted">Zoom<select aria-label={`Block ${index + 1} zoom`} value={zoom.override ?? 'pane'} onChange={event => zoom.set(event.target.value === 'pane' ? null : Number(event.target.value))} title="Choose an override, or follow the notebook zoom" className="max-w-24 rounded border border-panel-border bg-[#0b0d12] px-1 py-0.5 text-[10px] text-slate-300"><option value="pane">Pane · {zoom.panePercent}%</option>{STEPS.map(value => <option key={value} value={value}>{value}%</option>)}</select></label>;
}
