'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { restoreStudyItem, permanentlyDeleteStudyItem } from '@/app/study/actions';
import type { getStudyTrash } from '@/lib/study-trash';
import { studyHref } from '@/lib/study';
import { notifyKnowledgeChanged } from '../knowledge-context';

export function StudyTrash({ trash }: { trash: Awaited<ReturnType<typeof getStudyTrash>> }) {
  const router = useRouter();
  const [query, setQuery] = useState(''), [error, setError] = useState(''), [pending, start] = useTransition();
  const items = [
    ...trash.materials.map((item) => ({ ...item, resourceId: item.id, kind: 'material' as const, canRestore: true, description: `${item.kind === 'pdf' ? 'PDF book' : item.kind === 'youtube' ? 'YouTube course' : 'Course'} · ${item.count} chapters / notes` })),
    ...trash.chapters.map((item) => ({ ...item, kind: 'chapter' as const, description: `Chapter / lesson · ${item.resourceTitle}` })),
  ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  const visible = items.filter((item) => `${item.title} ${item.description}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const act = (item: typeof items[number], permanent: boolean) => {
    if (pending) return;
    if (permanent && !window.confirm(item.kind === 'material' ? `Permanently delete “${item.title}”, its PDF, all chapter notes, highlights, and progress? This cannot be undone.` : `Permanently delete “${item.title}” and its trashed child lessons, notes, and highlights? This cannot be undone.`)) return;
    start(async () => {
      setError('');
      try {
        if (permanent) {
          const result = await permanentlyDeleteStudyItem(item.kind, item.id);
          if (!result.ok) { setError(result.error); router.refresh(); return; }
        } else {
          const result = await restoreStudyItem(item.kind, item.id);
          if (!result.ok) { setError(result.error); router.refresh(); return; }
          router.push(item.kind === 'material' ? `/study/${result.resourceId}` : studyHref(result.resourceId, item.id));
        }
        notifyKnowledgeChanged(); router.refresh();
      } catch { setError('Could not update Study Trash. Refresh and try again.'); }
    });
  };
  return <main data-testid="study-trash" className="mx-auto max-w-4xl space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">Study Trash</h1><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Materials keep their PDF, chapter notes, highlights, and progress. Items stay here until you delete them permanently. Restore a material to see chapters you had trashed separately.</p></div><Link href="/study" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-accent">← Study</Link></header>
    {error && <p role="alert" className="rounded-lg border border-rose-400/30 p-3 text-sm text-rose-300">{error}</p>}
    {items.length > 0 && <label className="block text-xs text-muted">Search Trash<input aria-label="Search Study Trash" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Material or chapter title…" className="mt-2 w-full rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent" /></label>}
    <p role="status" className="text-xs text-muted">{pending ? 'Updating Trash…' : `${trash.materials.length} materials · ${trash.chapters.length} chapters / lessons in Trash`}</p>
    <div className="space-y-3">{visible.map((item) => <article key={`${item.kind}:${item.id}`} className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-xl border border-panel-border bg-panel p-4"><div className="min-w-0 flex-1 basis-48"><h2 className="break-words text-sm font-semibold text-white">{item.title}</h2><p className="mt-1 break-words text-xs text-muted">{item.description}</p><p className="mt-2 text-[11px] text-muted">Moved to Trash <time dateTime={item.deletedAt}>{item.deletedAt.slice(0, 10)}</time></p>{!item.canRestore && <p className="mt-2 text-xs text-amber-200">Restore the parent chapter first.</p>}</div><div className="flex flex-wrap gap-2"><button type="button" disabled={pending || !item.canRestore} onClick={() => act(item, false)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Restore</button><button type="button" disabled={pending} onClick={() => act(item, true)} className="rounded-lg border border-rose-400/30 px-3 py-2 text-xs text-rose-300 disabled:opacity-50">Delete permanently</button></div></article>)}</div>
    {!visible.length && <section className="rounded-xl border border-dashed border-panel-border p-10 text-center"><h2 className="text-lg font-semibold text-white">{items.length ? 'No matching items' : 'Trash is empty'}</h2><p className="mt-2 text-sm text-muted">{items.length ? 'Try another material or chapter title.' : 'Materials and chapters you move to Trash will appear here.'}</p></section>}
  </main>;
}
