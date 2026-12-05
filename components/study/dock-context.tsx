'use client';
import { createContext, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { DockviewApi } from 'dockview-react';
import type { JournalBlock } from '@/lib/journal';
import type { StudyResource } from '@/lib/study';
import { parkStudyPanes } from '@/lib/study-dock-host';
import { paneId, type StudyPane, type StudyPaneDirection } from '@/lib/study-dock-layout';
import { projectFileName } from '@/lib/project-file-path.mjs';
import { terminalPaneTitle } from '@/lib/terminal-panes';
import { blockLabel } from '@/lib/study-notebook';

export type StudyDockProps = {
  ownerId: string; resource: StudyResource; resources: StudyResource[]; blocks: JournalBlock[]; children: ReactNode;
  flushRef: RefObject<{ flush(): Promise<boolean> } | null>;
  beforeChange: () => Promise<boolean>; flushSource: () => Promise<boolean>; createBlock: (kind: 'text' | 'board' | 'code') => JournalBlock | null;
  renderMaterial: (resourceId: string, ref: (handle: { flush(): Promise<boolean> } | null) => void) => ReactNode;
  addMaterial: (onAdded: (id: string) => void) => void;
  renderCards: () => ReactNode;
};
type DockContext = StudyDockProps & { error: string; slots: ReadonlyMap<string, HTMLElement>; registerSlot(id: string, node: HTMLElement | null): void; setApi(api: DockviewApi | null): void; api: React.RefObject<DockviewApi | null>; open(pane: StudyPane, direction?: StudyPaneDirection, referenceId?: string): void; close(id: string): Promise<void>; guard(): Promise<boolean>; registerGuard(id: string, callback: (() => Promise<boolean>) | null): void; title(pane: StudyPane): string };
const Context = createContext<DockContext | null>(null);
export const useStudyDock = () => useContext(Context);
export function StudyDockProvider(props: StudyDockProps) {
  const [error, setError] = useState('');
  const [slots, setSlots] = useState(new Map<string, HTMLElement>());
  const api = useRef<DockviewApi | null>(null), guards = useRef(new Map<string, () => Promise<boolean>>()), current = useRef(props);
  useEffect(() => { current.current = props; }, [props]);
  const registerSlot = useCallback((id: string, node: HTMLElement | null) => setSlots(before => { if (before.get(id) === node || !node && !before.has(id)) return before; const next = new Map(before); if (node) next.set(id, node); else next.delete(id); return next; }), []);
  const registerGuard = useCallback((id: string, callback: (() => Promise<boolean>) | null) => { if (callback) guards.current.set(id, callback); else guards.current.delete(id); }, []);
  const flushExtras = async () => { for (const flush of guards.current.values()) if (!await flush()) return false; return true; };
  useImperativeHandle(props.flushRef, () => ({ flush: flushExtras }));
  const guard = async () => {
    try {
      if (!await current.current.beforeChange()) { setError('Save or resolve pending notes and highlights before changing the layout.'); return false; }
      if (!await flushExtras()) { setError('A material has unsaved changes. Retry saving before closing or replacing its pane.'); return false; }
      setError(''); return true;
    } catch { setError('Could not save pending work. The current panes have been kept open.'); return false; }
  };
  const close = async (id: string) => {
    const panel = api.current?.getPanel(id);
    if (!panel) return;
    // Notebook and block editors stay mounted when parked. Only flush the source or material being closed.
    const flush = id === 'source' ? current.current.flushSource : guards.current.get(id);
    try {
      if (await flush?.() === false) {
        setError('This pane has unsaved changes. Retry saving before closing it.');
        return;
      }
    } catch {
      setError('Could not save this pane. Retry saving before closing it.');
      return;
    }
    if (api.current?.getPanel(id) !== panel) return;
    parkStudyPanes(id, true);
    panel.api.close();
    setError('');
  };
  const title = (pane: StudyPane) => {
    switch (pane.kind) {
      case 'terminal': case 'herdr': return terminalPaneTitle(paneId(pane));
      case 'browser': return 'Browser';
      case 'source': return props.resource.title;
      case 'notebook': return 'Notebook';
      case 'cards': return 'Recall cards';
      case 'files': return 'Files';
      case 'file': return projectFileName(pane.relativePath);
      case 'diff': return `${projectFileName(pane.relativePath)} · Diff`;
      case 'block': return blockLabel(props.blocks.find(block => block.id === pane.blockId) ?? { id: '', type: 'text', text: 'Unavailable block' });
      case 'material': return props.resources.find(resource => resource.id === pane.resourceId)?.title ?? 'Unavailable material';
    }
  };
  const open = (pane: StudyPane, direction: StudyPaneDirection = 'right', referenceId?: string) => {
    if (pane.kind === 'source' && props.resource.kind === 'topic') return;
    const dock = api.current; if (!dock) return;
    const existing = dock.getPanel(paneId(pane));
    if (existing) {
      if (pane.kind === 'file' && pane.line) existing.api.updateParameters(pane);
      existing.api.setActive();
      return;
    }
    const reference = (referenceId && dock.getPanel(referenceId)) || dock.activePanel;
    const position = pane.kind === 'files' && direction === 'left' ? { direction } : reference ? { referencePanel: reference.id, direction } : undefined;
    dock.addPanel({ id: paneId(pane), component: 'study', params: pane, title: title(pane), renderer: 'always', position, initialWidth: pane.kind === 'files' ? 280 : undefined });
  };
  useEffect(() => {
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
  return <Context value={{ ...props, error, slots, registerSlot, registerGuard, api, setApi: value => { api.current = value; }, title, open, close, guard }}>{props.children}</Context>;
}
