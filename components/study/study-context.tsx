'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { RecallCreateButton } from '../recall/create';
import { JournalToc } from '../journal-toc';
import { DocumentConnections } from '../document-connections';
import { useKnowledge } from '../knowledge-context';
import { documentLinks, localDocuments } from '@/lib/knowledge';
import type { JournalBlock } from '@/lib/journal';
import type { StudyAnnotation, StudyUnit } from '@/lib/study';
import { cn } from '@/lib/cn';
const Graph = dynamic(() => import('../knowledge-graph'), { ssr: false });
const tabs = ['contents', 'highlights', 'connections', 'graph'] as const;
function subscribe(callback: () => void) { const query = matchMedia('(min-width: 1800px)'); query.addEventListener('change', callback); return () => query.removeEventListener('change', callback); }
export function StudyContext({ open, onClose, unit, sourceUnitId, blocks, annotations: savedAnnotations, onJump, onQuote, onDelete, beforeContentsJump }: { open: boolean; onClose: () => void; unit: StudyUnit; sourceUnitId?: string; blocks: JournalBlock[]; annotations: StudyAnnotation[]; onJump: (item: StudyAnnotation) => void; onQuote: (item: StudyAnnotation) => void; onDelete: (item: StudyAnnotation) => void; beforeContentsJump: () => void }) {
  const desktop = useSyncExternalStore(subscribe, () => matchMedia('(min-width: 1800px)').matches, () => false);
  const [tab, setTab] = useState<(typeof tabs)[number]>('contents'), [all, setAll] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { documents } = useKnowledge(), focus = `study:${unit.id}`;
  const annotationUnitId = sourceUnitId ?? unit.id;
  const annotations = savedAnnotations.filter(item => item.data.deleted !== true);
  const titles = useMemo(() => new Map(documents.filter((doc) => doc.kind === 'problem').map((doc) => [Number(doc.id.slice(8)), doc.title])), [documents]);
  const graph = useMemo(() => { const current = documents.find((doc) => doc.id === focus); return current ? localDocuments([...documents.filter((doc) => doc.id !== focus), { ...current, ...documentLinks(blocks, documents) }], focus) : []; }, [documents, focus, blocks]);
  useEffect(() => { if (!open || desktop || !dialog.current) return; const element = dialog.current, previous = document.activeElement as HTMLElement, overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; element.showModal(); return () => { element.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); }; }, [open, desktop]);
  if (!open) return null;
  const content = <><header className="flex shrink-0 items-center justify-between border-b border-panel-border p-3"><h2 id="study-context-title" className="text-sm font-medium">Study context</h2><button type="button" aria-label="Close study context" onClick={onClose} className="px-2 text-muted">×</button></header><div role="tablist" aria-label="Study context tabs" className="flex shrink-0 flex-wrap gap-1 border-b border-panel-border p-2">{tabs.map((item, index) => <button key={item} type="button" role="tab" id={`study-context-${item}-tab`} aria-selected={tab === item} aria-controls={`study-context-${item}-panel`} tabIndex={tab === item ? 0 : -1} onClick={() => setTab(item)} onKeyDown={(event) => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[3] : tabs[(index + (event.key === 'ArrowRight' ? 1 : 3)) % 4]; setTab(next); document.getElementById(`study-context-${next}-tab`)?.focus(); }} className={cn('rounded px-2 py-1.5 text-[11px] capitalize', tab === item ? 'bg-accent/15 text-accent' : 'text-muted')}>{item}</button>)}</div><div role="tabpanel" id={`study-context-${tab}-panel`} aria-labelledby={`study-context-${tab}-tab`} tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3">
    {tab === 'contents' && <JournalToc blocks={blocks} problemTitles={titles} scopeSelector="[data-testid=study-notes]" label="Study notes contents" beforeJump={() => { beforeContentsJump(); if (!desktop) onClose(); }} />}
    {tab === 'connections' && <DocumentConnections documentId={focus} onShowGraph={() => setTab('graph')} />}
    {tab === 'graph' && <Graph documents={graph} focus={focus} compact />}
    {tab === 'highlights' && <div className="space-y-3"><label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />All chapters / lessons</label>{annotations.filter((item) => all || item.unitId === annotationUnitId).map((item) => <article key={item.id} className="space-y-2 rounded-lg border border-panel-border p-3"><button type="button" onClick={() => { onJump(item); if (!desktop) onClose(); }} className="text-xs font-medium text-accent">{item.kind === 'bookmark' ? 'Bookmark' : 'Highlight / annotation'} · PDF page {item.page}</button><p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-200">{item.text || 'PDF annotation'}</p>{item.comment && <p className="break-words text-xs text-muted">{item.comment}</p>}<div className="flex flex-wrap items-center gap-3 text-[11px]"><RecallCreateButton source={{ studyUnitId: item.unitId, annotationId: item.id, page: item.page }} initialAnswer={item.text || item.comment} /><button type="button" onClick={() => { onQuote(item); if (!desktop) onClose(); }} className="text-accent">Send to notes</button><button type="button" onClick={() => onDelete(item)} className="text-rose-300">Delete</button></div></article>)}{!annotations.some((item) => all || item.unitId === annotationUnitId) && <p className="text-xs leading-relaxed text-muted">Your saved PDF highlights, annotations, and bookmarks will appear here.</p>}</div>}
  </div></>;
  return desktop ? <aside aria-label="Study context" className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel">{content}</aside> : <dialog ref={dialog} aria-labelledby="study-context-title" onCancel={(event) => { event.preventDefault(); onClose(); }} className="m-auto max-h-[85dvh] w-[min(94vw,420px)] overflow-y-auto rounded-xl border border-panel-border bg-panel p-0 text-slate-200 backdrop:bg-black/65">{content}</dialog>;
}
