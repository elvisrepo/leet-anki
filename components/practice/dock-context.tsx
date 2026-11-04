'use client';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DockviewApi } from 'dockview-react';
import { movePaneHost } from '@/lib/study-dock-host';
import { PRACTICE_PANES, type PracticePane } from '@/lib/practice-dock-layout';
const PARK = 'practice-park-panes';
export function parkPracticePanes(problemId: number, id?: string) { window.dispatchEvent(new CustomEvent(PARK, { detail: { problemId, id } })); }
type PracticeDock = {
  problemId: number; enabled: boolean; error: string; slots: ReadonlyMap<string, HTMLElement>; opened: ReadonlySet<string>;
  api: React.RefObject<DockviewApi | null>; setEnabled(enabled: boolean): Promise<void>; guard(): Promise<boolean>;
  setApi(api: DockviewApi | null): void; setGuard(callback: (() => Promise<boolean>) | null): void; registerSlot(id: string, node: HTMLElement | null): void;
  open(id: PracticePane, direction?: 'right' | 'below' | 'within'): void; close(id: string): Promise<void>;
};
const Context = createContext<PracticeDock | null>(null);
export const usePracticeDock = () => useContext(Context)!;
export function PracticeDockProvider({ problemId, children }: { problemId: number; children: ReactNode }) {
  const [enabled, setMode] = useState(false), [error, setError] = useState('');
  const [slots, setSlots] = useState(new Map<string, HTMLElement>()), [opened, setOpened] = useState(new Set<string>());
  const api = useRef<DockviewApi | null>(null), beforeChange = useRef<(() => Promise<boolean>) | null>(null);
  useEffect(() => { const frame = requestAnimationFrame(() => { try { setMode(localStorage.getItem(`practice-dock-mode:${problemId}`) === 'true'); } catch {} }); return () => cancelAnimationFrame(frame); }, [problemId]);
  const setGuard = useCallback((callback: (() => Promise<boolean>) | null) => { beforeChange.current = callback; }, []);
  const registerSlot = useCallback((id: string, node: HTMLElement | null) => {
    setSlots(before => { if (before.get(id) === node || !node && !before.has(id)) return before; const next = new Map(before); if (node) next.set(id, node); else next.delete(id); return next; });
    if (node) setOpened(before => before.has(id) ? before : new Set([...before, id]));
  }, []);
  const guard = async () => { try { if (await beforeChange.current?.() === false) { setError('Save or resolve pending work before changing the layout. Your panes remain open.'); return false; } setError(''); return true; } catch { setError('Could not save pending work. Your panes remain open.'); return false; } };
  const open = (id: PracticePane, direction: 'right' | 'below' | 'within' = 'right') => {
    const dock = api.current; if (!dock) return;
    const existing = dock.getPanel(id); if (existing) { existing.api.setActive(); return; }
    dock.addPanel({ id, component: 'practice', title: PRACTICE_PANES[id], params: { id }, renderer: 'always', position: dock.activePanel ? { referencePanel: dock.activePanel.id, direction } : undefined });
  };
  useEffect(() => {
    if (!enabled) return;
    const code = () => open('code');
    const solution = () => { if (new URLSearchParams(location.search).get('tab') === 'solution') open('solution'); };
    window.addEventListener('global-search-open-code', code); window.addEventListener('global-search-open-block', solution);
    return () => { window.removeEventListener('global-search-open-code', code); window.removeEventListener('global-search-open-block', solution); };
  });
  return <Context value={{ problemId, enabled, error, slots, opened, api, setApi: value => { api.current = value; }, setGuard, registerSlot, open, guard,
    setEnabled: async value => { if (!await guard()) return; if (!value) parkPracticePanes(problemId); setMode(value); try { localStorage.setItem(`practice-dock-mode:${problemId}`, String(value)); } catch {} },
    close: async id => { if (!await guard()) return; parkPracticePanes(problemId, id); api.current?.getPanel(id)?.api.close(); },
  }}>{children}</Context>;
}
/** Each editor has one portal host, retained when tabs close, move, or are restored. */
export function PracticePaneSurface({ id, children }: { id: PracticePane; children: ReactNode }) {
  const dock = usePracticeDock(), inline = useRef<HTMLDivElement>(null), nodeRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = document.createElement('div'); nodeRef.current = node;
    node.style.cssText = 'height:100%;min-height:0;min-width:0;display:flex;flex-direction:column';
    inline.current?.appendChild(node);
    const park = (event: Event) => { const value = (event as CustomEvent).detail; if (value.problemId !== dock.problemId || value.id && value.id !== id) return; if (inline.current) movePaneHost(node, inline.current); };
    window.addEventListener(PARK, park);
    const frame = requestAnimationFrame(() => setHost(node));
    return () => { cancelAnimationFrame(frame); window.removeEventListener(PARK, park); node.remove(); };
  }, [id, dock.problemId]);
  const target = dock.enabled ? dock.slots.get(id) : null;
  // Layout effects move the existing editor before the browser paints a changed layout.
  useMoveSurface(host, nodeRef, target, inline);
  return <div ref={inline} className="h-full min-h-0 min-w-0">{host ? createPortal(children, host) : null}</div>;
}
function useMoveSurface(host: HTMLElement | null, nodeRef: RefObject<HTMLDivElement | null>, target: HTMLElement | null | undefined, inline: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => { const node = nodeRef.current, destination = target ?? inline.current; if (node && destination) movePaneHost(node, destination); }, [host, target, nodeRef, inline]);
}
