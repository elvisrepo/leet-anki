'use client';
import Link from 'next/link';
import { useKnowledge } from './knowledge-context';
export function DocumentConnections({ documentId, onShowGraph }: { documentId: string; onShowGraph?: () => void }) {
  const { documents, loading, error, refresh } = useKnowledge();
  const current = documents.find((doc) => doc.id === documentId);
  const backlinks = documents.filter((doc) => doc.outgoing.includes(documentId));
  const outgoing = documents.filter((doc) => current?.outgoing.includes(doc.id));
  return <aside aria-label="Document connections" className="space-y-3 rounded-lg border border-panel-border p-3 text-xs">
    <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-slate-200">Connections</h3>{onShowGraph ? <button type="button" onClick={onShowGraph} className="cursor-pointer text-accent hover:underline">Local graph ↗</button> : <Link className="text-accent hover:underline" href={`/notes?graph=1&focus=${encodeURIComponent(documentId)}`}>Local graph ↗</Link>}</div>
    {loading && <p className="text-muted">Loading connections…</p>}
    {error && <button type="button" className="text-rose-300" onClick={() => void refresh()}>Could not load connections. Retry</button>}
    {!!current?.tags.length && <div><h4 className="mb-1 text-muted">{current.kind === 'problem' || current.kind === 'solution' ? 'Patterns' : 'Tags'}</h4><div className="flex flex-wrap gap-1.5">{current.tags.map((tag) => <Link key={tag} className="rounded-full bg-accent/10 px-2 py-1 text-accent hover:bg-accent/20" href={`/notes?tag=${encodeURIComponent(tag)}`}>#{tag}</Link>)}</div></div>}
    <div><h4 className="mb-1 text-muted">Backlinks · {backlinks.length}</h4>{backlinks.map((doc) => <Link key={doc.id} href={doc.href} className="block break-words py-1 text-accent hover:underline">{doc.title} <span className="text-muted">· {doc.kind}</span></Link>)}{!backlinks.length && !loading && <p className="text-muted">No documents link here yet.</p>}</div>
    {!!outgoing.length && <div><h4 className="mb-1 text-muted">Links · {outgoing.length}</h4>{outgoing.map((doc) => <Link key={doc.id} href={doc.href} className="block break-words py-1 text-accent hover:underline">{doc.title}</Link>)}</div>}
    {!!current?.unresolved.length && <div><h4 className="mb-1 text-muted">Unresolved links</h4>{current.unresolved.map((title) => title.startsWith('/') ? <p key={title} className="break-all py-1 text-amber-300">Missing document: {title}</p> : <Link key={title} href={`/notes?create=${encodeURIComponent(title)}`} className="block py-1 text-accent hover:underline">Create “{title}”</Link>)}</div>}
  </aside>;
}
