'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { DocumentConnections } from './document-connections';
import { useKnowledge } from './knowledge-context';
import { noteOutline } from '@/lib/notes-context';
import { documentLinks, localDocuments } from '@/lib/knowledge';
import type { JournalBlock } from '@/lib/journal';
import { cn } from '@/lib/cn';
const Graph = dynamic(() => import('./knowledge-graph'), { ssr: false, loading: () => <p className="text-xs text-muted">Loading graph…</p> });
const tabs = ['connections', 'outline', 'graph'] as const;
const media = '(min-width: 1536px)';
function subscribe(callback: () => void) { const query = matchMedia(media); query.addEventListener('change', callback); return () => query.removeEventListener('change', callback); }
export function JournalContext({ id, title, blocks, open, onClose }: { id: number; title: string; blocks: JournalBlock[]; open: boolean; onClose: () => void }) {
  const { documents } = useKnowledge();
  const [tab, setTab] = useState<(typeof tabs)[number]>('connections');
  const desktop = useSyncExternalStore(subscribe, () => matchMedia(media).matches, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const headings = useMemo(() => noteOutline(blocks), [blocks]);
  const focus = `journal:${id}`;
  const graph = useMemo(() => {
    const current = documents.find((doc) => doc.id === focus);
    return current ? localDocuments([...documents.filter((doc) => doc.id !== focus), { ...current, title: title || current.title, ...documentLinks(blocks, documents) }], focus) : [];
  }, [documents, focus, title, blocks]);
  useEffect(() => {
    if (!open || desktop || !dialog.current) return;
    const element = dialog.current, previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, [open, desktop]);
  if (!open) return null;
  const content = <><header className="flex items-center justify-between border-b border-panel-border p-3"><h3 className="text-sm font-medium text-white" id="journal-context-title">Entry context</h3><button type="button" onClick={onClose} aria-label="Close entry context" className="rounded px-2 py-1 text-muted hover:bg-white/5">×</button></header>
    <div role="tablist" aria-label="Journal context tabs" className="flex gap-1 border-b border-panel-border p-2">{tabs.map((item, index) => <button key={item} id={`journal-${item}-tab`} type="button" role="tab" aria-selected={tab === item} aria-controls={`journal-${item}-panel`} tabIndex={tab === item ? 0 : -1} onClick={() => setTab(item)} onKeyDown={(event) => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[2] : tabs[(index + (event.key === 'ArrowRight' ? 1 : 2)) % 3]; setTab(next); document.getElementById(`journal-${next}-tab`)?.focus(); }} className={cn('rounded px-2 py-1.5 text-[11px] capitalize', tab === item ? 'bg-accent/15 text-accent' : 'text-muted')}>{item}</button>)}</div>
    <div role="tabpanel" id={`journal-${tab}-panel`} aria-labelledby={`journal-${tab}-tab`} tabIndex={0} className="min-w-0 overflow-y-auto p-3">
      {tab === 'connections' && <DocumentConnections documentId={focus} onShowGraph={() => setTab('graph')} />}
      {tab === 'graph' && <div className="space-y-3"><Graph documents={graph} focus={focus} compact /><p className="text-[11px] leading-relaxed text-muted">Direct links and backlinks for this entry. Tags do not create graph edges.</p></div>}
      {tab === 'outline' && <nav aria-label="Journal outline">{headings.map((heading) => <button type="button" key={heading.id} onClick={() => { if (!desktop) onClose(); requestAnimationFrame(() => { const block = document.querySelector(`[data-journal-block-id="${CSS.escape(heading.blockId)}"], [data-block-id="${CSS.escape(heading.blockId)}"]`); const target = [...(block?.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6') ?? [])].filter((node) => node.getClientRects().length)[heading.index] ?? block; target?.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (target instanceof HTMLElement) { target.tabIndex = -1; target.focus({ preventScroll: true }); } }); }} style={{ paddingLeft: (heading.level - 1) * 10 + 8 }} className="block w-full rounded py-2 text-left text-xs text-slate-300 hover:bg-white/5">{heading.text}</button>)}{!headings.length && <p className="text-xs leading-relaxed text-muted">Add headings to your text blocks to navigate this entry.</p>}</nav>}
    </div></>;
  return desktop ? <aside aria-label="Journal entry context" className="min-w-0 self-start rounded-lg border border-panel-border bg-background">{content}</aside> : <dialog ref={dialog} aria-labelledby="journal-context-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 m-auto max-h-[85dvh] w-[min(92vw,400px)] overflow-y-auto rounded-xl border border-panel-border bg-panel p-0 text-slate-200 backdrop:bg-black/60">{content}</dialog>;
}
