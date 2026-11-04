'use client';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DockviewApi } from 'dockview-react';
import { movePaneHost } from '@/lib/study-dock-host';
import type { SerializedDockview } from 'dockview-react';
export type DockLayoutConfig = { namespace: string; ownerId: string; paneTitles: Record<string, string>; defaults: string[]; widths?: Record<string, number>; read(value: unknown): SerializedDockview | null; serialize(layout: SerializedDockview): unknown };

const PARK = 'workspace-park-panes';
export function parkWorkspacePanes(scope: string, id?: string) { window.dispatchEvent(new CustomEvent(PARK, { detail: { scope, id } })); }
type WorkspaceDock = {
  config: DockLayoutConfig; scope: string; enabled: boolean; error: string; slots: ReadonlyMap<string, HTMLElement>; opened: ReadonlySet<string>;
  api: React.RefObject<DockviewApi | null>; setEnabled(enabled: boolean): Promise<void>; guard(): Promise<boolean>;
  registerGuard(id: string, callback: (() => Promise<boolean>) | null): void; setApi(api: DockviewApi | null): void; setGuard(callback: (() => Promise<boolean>) | null): void; registerSlot(id: string, node: HTMLElement | null): void;
  open(id: string, direction?: 'right' | 'below' | 'within'): void; close(id: string): Promise<void>;
};
const Context = createContext<WorkspaceDock | null>(null);
export const useWorkspaceDock = () => useContext(Context)!;
export function DockLayoutProvider({ config, children }: { config: DockLayoutConfig; children: ReactNode }) {
  const scope = `${config.namespace}:${config.ownerId}`;
  const [enabled, setMode] = useState(false), [error, setError] = useState('');
  const [slots, setSlots] = useState(new Map<string, HTMLElement>()), [opened, setOpened] = useState(new Set<string>());
  const api = useRef<DockviewApi | null>(null), beforeChange = useRef<(() => Promise<boolean>) | null>(null), guards = useRef(new Map<string, () => Promise<boolean>>());
  useEffect(() => { const frame = requestAnimationFrame(() => { try { setMode(localStorage.getItem(`${config.namespace}-dock-mode:${config.ownerId}`) === 'true'); } catch {} }); return () => cancelAnimationFrame(frame); }, [config.namespace, config.ownerId]);
  const setGuard = useCallback((callback: (() => Promise<boolean>) | null) => { beforeChange.current = callback; }, []);
  const registerGuard = useCallback((id: string, callback: (() => Promise<boolean>) | null) => { if (callback) guards.current.set(id, callback); else guards.current.delete(id); }, []);
  const registerSlot = useCallback((id: string, node: HTMLElement | null) => {
    setSlots(before => { if (before.get(id) === node || !node && !before.has(id)) return before; const next = new Map(before); if (node) next.set(id, node); else next.delete(id); return next; });
    if (node) setOpened(before => before.has(id) ? before : new Set([...before, id]));
  }, []);
  const guard = async () => { try { if (await beforeChange.current?.() === false || !await (async () => { for (const callback of guards.current.values()) if (!await callback()) return false; return true; })()) { setError('Save or resolve pending work before changing the layout. Your panes remain open.'); return false; } setError(''); return true; } catch { setError('Could not save pending work. Your panes remain open.'); return false; } };
  const open = (id: string, direction: 'right' | 'below' | 'within' = 'right') => {
    const dock = api.current; if (!dock || !Object.hasOwn(config.paneTitles, id)) return;
    const existing = dock.getPanel(id); if (existing) { existing.api.setActive(); return; }
    dock.addPanel({ id, component: config.namespace, title: config.paneTitles[id], params: { id }, renderer: 'always', position: dock.activePanel ? { referencePanel: dock.activePanel.id, direction } : undefined });
  };
  return <Context value={{ config, scope, enabled, error, slots, opened, api, setApi: value => { api.current = value; }, setGuard, registerGuard, registerSlot, open, guard,
    setEnabled: async value => { if (!await guard()) return; if (!value) parkWorkspacePanes(scope); setMode(value); try { localStorage.setItem(`${config.namespace}-dock-mode:${config.ownerId}`, String(value)); } catch {} },
    close: async id => { if (!await guard()) return; parkWorkspacePanes(scope, id); api.current?.getPanel(id)?.api.close(); },
  }}>{children}</Context>;
}
/** Each editor has one portal host, retained when tabs close, move, or are restored. */
export function DockPaneSurface({ id, children }: { id: string; children: ReactNode }) {
  const dock = useWorkspaceDock(), inline = useRef<HTMLDivElement>(null), nodeRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = document.createElement('div'); nodeRef.current = node;
    node.style.cssText = 'height:100%;min-height:0;min-width:0;display:flex;flex-direction:column';
    inline.current?.appendChild(node);
    const park = (event: Event) => { const value = (event as CustomEvent).detail; if (value.scope !== dock.scope || value.id && value.id !== id) return; if (inline.current) movePaneHost(node, inline.current); };
    window.addEventListener(PARK, park);
    const frame = requestAnimationFrame(() => setHost(node));
    return () => { cancelAnimationFrame(frame); window.removeEventListener(PARK, park); node.remove(); };
  }, [id, dock.scope]);
  const target = dock.enabled ? dock.slots.get(id) : null;
  // Layout effects move the existing editor before the browser paints a changed layout.
  useMoveSurface(host, nodeRef, target, inline);
  return <div ref={inline} className="h-full min-h-0 min-w-0">{host ? createPortal(children, host) : null}</div>;
}
function useMoveSurface(host: HTMLElement | null, nodeRef: RefObject<HTMLDivElement | null>, target: HTMLElement | null | undefined, inline: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => { const node = nodeRef.current, destination = target ?? inline.current; if (node && destination) movePaneHost(node, destination); }, [host, target, nodeRef, inline]);
}
