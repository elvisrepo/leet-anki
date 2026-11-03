'use client';

import Link from 'next/link';
import type { KnowledgeDocument } from '@/lib/knowledge';

export function NotesHome({ documents, pinnedIds, filtered, pending, loading = false, createTitle, onCreate, onPin }: {
  documents: KnowledgeDocument[]; pinnedIds: string[]; filtered: boolean; pending: boolean; loading?: boolean;
  createTitle?: string; onCreate: (title?: string) => void; onPin: (id: string, pinned: boolean) => void;
}) {
  const pins = new Set(pinnedIds);
  const isPinned = (doc: KnowledgeDocument) => doc.kind === 'note' && pins.has(doc.id.slice(5));
  const pinned = documents.filter(isPinned).sort((a, b) => a.title.localeCompare(b.title));
  const recent = documents.filter((doc) => !isPinned(doc)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title)).slice(0, 8);
  const rows = (items: KnowledgeDocument[]) => <div className="divide-y divide-panel-border">{items.map((doc) => <div key={doc.id} className="flex min-w-0 items-start gap-2 py-4">
    <Link href={doc.href} className="min-w-0 flex-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <span className="block break-words text-sm font-semibold text-slate-100 hover:text-accent">{doc.title}</span>
      <span className="mt-1 block text-[11px] text-muted">{doc.folder || (doc.kind === 'note' ? 'Unfiled' : doc.kind === 'problem-note' ? 'Problem notes' : doc.kind)}{doc.updatedAt && <> · <time dateTime={doc.updatedAt}>{doc.updatedAt.slice(0, 10)}</time></>}</span>
      {doc.searchText.trim() && <span className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-muted">{doc.searchText.replace(/\s+/g, ' ').trim().slice(0, 150)}</span>}
    </Link>
    {doc.kind === 'note' && <button type="button" disabled={pending} aria-label={`${isPinned(doc) ? 'Unpin' : 'Pin'} ${doc.title}`} aria-pressed={isPinned(doc)} onClick={() => onPin(doc.id.slice(5), !isPinned(doc))} className={`shrink-0 cursor-pointer rounded-lg border px-2 py-1.5 text-[11px] disabled:opacity-50 ${isPinned(doc) ? 'border-accent/30 bg-accent/10 text-accent' : 'border-panel-border text-muted hover:border-accent/50 hover:text-accent'}`}>{isPinned(doc) ? '★ Pinned' : '☆ Pin'}</button>}
  </div>)}</div>;
  return <div className="space-y-6">
    <header><h2 className="text-lg font-semibold text-white">Your notebook</h2><p className="mt-1 text-xs text-muted">Keep important notes close and pick up recent work.</p></header>
    {createTitle && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/5 p-3"><p className="break-words text-sm text-slate-200">Create a note for “{createTitle}”</p><button type="button" disabled={pending} onClick={() => onCreate(createTitle)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Create note</button></div>}
    {pinned.length > 0 && <section aria-label="Pinned notes"><h3 className="text-xs font-semibold uppercase tracking-wide text-accent">Pinned</h3>{rows(pinned)}</section>}
    {recent.length > 0 && <section aria-label="Recent notes"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{filtered ? 'Matching documents' : 'Recently edited'}</h3>{rows(recent)}</section>}
    {!documents.length && (loading ? <p role="status" className="py-8 text-center text-sm text-muted">Searching documents…</p> : <div className="flex min-h-52 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-panel-border px-4 text-center"><h3 className="text-sm font-semibold text-slate-200">{filtered ? 'No documents match these filters.' : 'Start your first note'}</h3><p className="max-w-sm text-xs leading-relaxed text-muted">{filtered ? 'Adjust the explorer search, folder, or tag filter.' : 'Add text, code, or a sketch, and use [[links]] to connect what you learn.'}</p>{!filtered && <button type="button" disabled={pending} onClick={() => onCreate()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">+ Create note</button>}</div>)}
  </div>;
}
