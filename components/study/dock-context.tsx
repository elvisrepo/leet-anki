'use client';
import { createContext, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { DockviewApi } from 'dockview-react';
import type { JournalBlock } from '@/lib/journal';
import type { StudyResource } from '@/lib/study';
import { parkStudyPanes } from '@/lib/study-dock-host';
import { paneId, type StudyPane } from '@/lib/study-dock-layout';
import { blockLabel } from '@/lib/study-notebook';

export type StudyDockProps = {
  ownerId: string; resource: StudyResource; resources: StudyResource[]; blocks: JournalBlock[]; children: ReactNode;
  flushRef: RefObject<{ flush(): Promise<boolean> } | null>;
  beforeChange: () => Promise<boolean>; createBlock: (kind: 'text' | 'board' | 'code') => JournalBlock | null;
  renderMaterial: (resourceId: string, ref: (handle: { flush(): Promise<boolean> } | null) => void) => ReactNode;
  renderCards: () => ReactNode;
};
type DockContext = StudyDockProps & { enabled: boolean; error: string; setEnabled(value: boolean): void; slots: ReadonlyMap<string, HTMLElement>; registerSlot(id: string, node: HTMLElement | null): void; setApi(api: DockviewApi | null): void; api: React.RefObject<DockviewApi | null>; open(pane: StudyPane, direction?: 'right' | 'below' | 'within'): void; close(id: string): Promise<void>; guard(): Promise<boolean>; registerGuard(id: string, callback: (() => Promise<boolean>) | null): void; title(pane: StudyPane): string };
const Context = createContext<DockContext | null>(null);
export const useStudyDock = () => useContext(Context);
export function StudyDockProvider(props: StudyDockProps) {
  const [enabled, setMode] = useState(false), [loaded, setLoaded] = useState(false), [error, setError] = useState('');
  const [slots, setSlots] = useState(new Map<string, HTMLElement>());
  const api = useRef<DockviewApi | null>(null), guards = useRef(new Map<string, () => Promise<boolean>>()), current = useRef(props);
  useEffect(() => { current.current = props; }, [props]);
  const registerSlot = useCallback((id: string, node: HTMLElement | null) => setSlots(before => { if (before.get(id) === node || !node && !before.has(id)) return before; const next = new Map(before); if (node) next.set(id, node); else next.delete(id); return next; }), []);
  const registerGuard = useCallback((id: string, callback: (() => Promise<boolean>) | null) => { if (callback) guards.current.set(id, callback); else guards.current.delete(id); }, []);
  const key = `study-dock-mode:${props.ownerId}`;
  useEffect(() => { const frame = requestAnimationFrame(() => { try { setMode(localStorage.getItem(key) === 'true'); } catch {} setLoaded(true); }); return () => cancelAnimationFrame(frame); }, [key]);
  useEffect(() => { if (loaded) try { localStorage.setItem(key, String(enabled)); } catch {} }, [enabled, key, loaded]);
  const flushExtras = async () => { for (const flush of guards.current.values()) if (!await flush()) return false; return true; };
  useImperativeHandle(props.flushRef, () => ({ flush: flushExtras }));
  const guard = async () => {
    try {
      if (!await current.current.beforeChange()) { setError('Save or resolve pending notes and highlights before changing the layout.'); return false; }
      if (!await flushExtras()) { setError('A material has unsaved changes. Retry saving before closing or replacing its pane.'); return false; }
      setError(''); return true;
    } catch { setError('Could not save pending work. The current panes have been kept open.'); return false; }
  };
  const title = (pane: StudyPane) => pane.kind === 'source' ? props.resource.title : pane.kind === 'notebook' ? 'Notebook' : pane.kind === 'cards' ? 'Recall cards' : pane.kind === 'block' ? blockLabel(props.blocks.find(block => block.id === pane.blockId) ?? { id: '', type: 'text', text: 'Unavailable block' }) : props.resources.find(resource => resource.id === pane.resourceId)?.title ?? 'Unavailable material';
  const open = (pane: StudyPane, direction: 'right' | 'below' | 'within' = 'right') => {
    const dock = api.current; if (!dock) return;
    const existing = dock.getPanel(paneId(pane)); if (existing) { existing.api.setActive(); return; }
    dock.addPanel({ id: paneId(pane), component: 'study', params: pane, title: title(pane), renderer: 'always', position: dock.activePanel ? { referencePanel: dock.activePanel.id, direction } : undefined });
  };
  useEffect(() => {
    if (!enabled) return;
    const reveal = (event: Event) => {
      const focus = (event as CustomEvent).detail?.focus ? new URL(location.href).searchParams.get('focus') : null;
      const panel = focus?.startsWith('block:') ? api.current?.getPanel(focus) : undefined;
      if (panel) panel.api.setActive(); else open({ kind: 'notebook' });
    };
    const source = () => open({ kind: 'source' });
    window.addEventListener('study-open-source-pane', source);
    window.addEventListener('study-open-notebook-pane', reveal);
    return () => { window.removeEventListener('study-open-notebook-pane', reveal); window.removeEventListener('study-open-source-pane', source); };
  });
  return <Context value={{ ...props, enabled, error, slots, registerSlot, registerGuard, api, setApi: value => { api.current = value; }, title, open,
    setEnabled: value => { void guard().then(ok => { if (ok) { if (!value) parkStudyPanes(); setMode(value); } }); },
    close: async id => { if (await guard()) { parkStudyPanes(id, true); api.current?.getPanel(id)?.api.close(); } }, guard,
  }}>{props.children}</Context>;
}
