'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { permanentlyDeleteNote, restoreNote } from '@/app/notes/actions';
import type { getTrashedNotes } from '@/lib/knowledge-queries';
import { notifyKnowledgeChanged } from './knowledge-context';

export function NotesTrash({ notes }: { notes: Awaited<ReturnType<typeof getTrashedNotes>> }) {
  const router = useRouter();
  const [query, setQuery] = useState(''), [error, setError] = useState(''), [pending, start] = useTransition();
  const visible = notes.filter((note) => `${note.title} ${note.folder} ${note.tags.join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const act = (id: string, title: string, permanent: boolean) => {
    if (pending) return;
    if (permanent && !window.confirm(`Permanently delete “${title}”? This cannot be undone.`)) return;
    start(async () => {
      setError('');
      try {
        const result = await (permanent ? permanentlyDeleteNote(id) : restoreNote(id));
        if (!result.ok) { setError(result.error ?? 'Could not update Trash.'); router.refresh(); return; }
        notifyKnowledgeChanged();
        if (!permanent) router.push(`/notes/${id}`);
        router.refresh();
      } catch { setError('Could not update Trash. Your saved notes are unchanged; try again.'); }
    });
  };
  return <main className="mx-auto max-w-4xl space-y-5" data-testid="notes-trash">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">Notes Trash</h1><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Restore notes with their blocks, images, tags, folder, and pin state. Notes stay here until you delete them permanently.</p></div><Link href="/notes" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-accent">← Notes</Link></header>
    {error && <p role="alert" className="rounded-lg border border-rose-400/30 p-3 text-sm text-rose-300">{error}</p>}
    {notes.length > 0 && <label className="block text-xs text-muted">Search Trash<input aria-label="Search Trash" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, folder, or tag…" className="mt-2 w-full rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent" /></label>}
    <p role="status" className="text-xs text-muted">{pending ? 'Updating Trash…' : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} in Trash`}</p>
    <div className="space-y-3">{visible.map((note) => <article key={note.id} className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-xl border border-panel-border bg-panel p-4"><div className="min-w-0 flex-1 basis-48"><h2 className="break-words text-sm font-semibold text-white">{note.title}</h2><p className="mt-1 break-words text-xs text-muted">{note.folder || 'Unfiled'} · {note.blockCount} blocks</p>{note.tags.length > 0 && <p className="mt-2 break-words text-xs text-muted">{note.tags.map((tag) => `#${tag}`).join(' ')}</p>}<p className="mt-2 text-[11px] text-muted">Moved to Trash <time dateTime={note.deletedAt}>{new Date(note.deletedAt).toISOString().slice(0, 10)}</time></p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={pending} onClick={() => act(note.id, note.title, false)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Restore</button><button type="button" disabled={pending} onClick={() => act(note.id, note.title, true)} className="rounded-lg border border-rose-400/30 px-3 py-2 text-xs text-rose-300 disabled:opacity-50">Delete permanently</button></div></article>)}</div>
    {!visible.length && <section className="rounded-xl border border-dashed border-panel-border p-10 text-center"><h2 className="text-lg font-semibold text-white">{notes.length ? 'No matching notes' : 'Trash is empty'}</h2><p className="mt-2 text-sm text-muted">{notes.length ? 'Try another title, folder, or tag.' : 'Notes you move to Trash will appear here.'}</p></section>}
  </main>;
}
