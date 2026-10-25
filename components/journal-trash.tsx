'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { permanentlyDeleteEntry, restoreEntry } from '@/app/actions';
import { notifyJournalChanged } from './journal-events';
import type { getTrashedJournalEntries } from '@/lib/queries';
import { notifyKnowledgeChanged } from './knowledge-context';

export function JournalTrash({ entries }: { entries: Awaited<ReturnType<typeof getTrashedJournalEntries>> }) {
  const router = useRouter();
  const [query, setQuery] = useState(''), [error, setError] = useState(''), [pending, start] = useTransition();
  const visible = entries.filter((entry) => `${entry.title ?? ''} ${entry.entryDate} ${entry.tags.join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const act = (id: number, title: string, permanent: boolean) => {
    if (pending) return;
    if (permanent && !window.confirm(`Permanently delete “${title}”? This cannot be undone.`)) return;
    start(async () => {
      setError('');
      try {
        const result = await (permanent ? permanentlyDeleteEntry(id) : restoreEntry(id));
        if (!result.ok) { setError(result.error ?? 'Could not update Trash.'); router.refresh(); return; }
        notifyJournalChanged({ id, removed: permanent }); notifyKnowledgeChanged();
        if (!permanent) router.push(`/journal/${id}`);
        router.refresh();
      } catch { setError('Could not update Trash. Your saved entries are unchanged; try again.'); }
    });
  };
  return <main className="mx-auto max-w-4xl space-y-5" data-testid="journal-trash">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">Journal Trash</h1><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Restore journal entries with their date, blocks, images, tags, and pin state. Entries stay here until you delete them permanently.</p></div><Link href="/journal?browse=1" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-accent">← Journal</Link></header>
    {error && <p role="alert" className="rounded-lg border border-rose-400/30 p-3 text-sm text-rose-300">{error}</p>}
    {entries.length > 0 && <label className="block text-xs text-muted">Search Trash<input aria-label="Search Trash" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, date, or tag…" className="mt-2 w-full rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent" /></label>}
    <p role="status" className="text-xs text-muted">{pending ? 'Updating Trash…' : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} in Trash`}</p>
    <div className="space-y-3">{visible.map((entry) => <article key={entry.id} className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-xl border border-panel-border bg-panel p-4"><div className="min-w-0 flex-1 basis-48"><h2 className="break-words text-sm font-semibold text-white">{entry.title || 'Untitled entry'}</h2><p className="mt-1 break-words text-xs text-muted">{entry.entryDate} · {entry.blockCount} blocks</p>{entry.tags.length > 0 && <p className="mt-2 break-words text-xs text-muted">{entry.tags.map((tag) => `#${tag}`).join(' ')}</p>}<p className="mt-2 text-[11px] text-muted">Moved to Trash <time dateTime={entry.deletedAt}>{new Date(entry.deletedAt).toISOString().slice(0, 10)}</time></p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={pending} onClick={() => act(entry.id, entry.title || 'Untitled entry', false)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Restore</button><button type="button" disabled={pending} onClick={() => act(entry.id, entry.title || 'Untitled entry', true)} className="rounded-lg border border-rose-400/30 px-3 py-2 text-xs text-rose-300 disabled:opacity-50">Delete permanently</button></div></article>)}</div>
    {!visible.length && <section className="rounded-xl border border-dashed border-panel-border p-10 text-center"><h2 className="text-lg font-semibold text-white">{entries.length ? 'No matching entries' : 'Trash is empty'}</h2><p className="mt-2 text-sm text-muted">{entries.length ? 'Try another title, date, or tag.' : 'Entries you move to Trash will appear here.'}</p></section>}
  </main>;
}
