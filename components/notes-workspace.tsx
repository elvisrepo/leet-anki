'use client';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { createFolder, createNote, deleteFolder, renameFolder } from '@/app/notes/actions';
import { useKnowledge, notifyKnowledgeChanged } from './knowledge-context';
import { type KnowledgeDocument } from '@/lib/knowledge';
import { graphDocuments as selectGraphDocuments, knowledgeEdges } from '@/lib/knowledge-graph';
import { cn } from '@/lib/cn';
const Graph = dynamic(() => import('./knowledge-graph'), { ssr: false, loading: () => <p className="p-4 text-sm text-muted">Loading graph…</p> });

export function NotesWorkspace({ initialDocuments, folders, currentId, graph: initialGraph, focus, createTitle, initialTag = '', children }: {
  initialDocuments: KnowledgeDocument[]; folders: string[]; currentId?: string; graph: boolean; focus?: string; createTitle?: string; initialTag?: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const knowledge = useKnowledge();
  const documents = knowledge.loading || knowledge.error ? initialDocuments : knowledge.documents;
  const [explorerOpen, setExplorerOpen] = useState(!currentId && !initialGraph);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [folder, setFolder] = useState<string | null>(null);
  const [tag, setTag] = useState(initialTag);
  const [showAllProblems, setShowAllProblems] = useState(false);
  const [hideIsolated, setHideIsolated] = useState(false);
  const [graph, setGraph] = useState(initialGraph);
  const [scope, setScope] = useState(focus ? 'local' : 'global');
  const [message, setMessage] = useState('');
  const [pending, start] = useTransition();
  const tags = [...new Set(documents.flatMap((doc) => doc.tags))].sort();
  const paths = useMemo(() => {
    const result = new Set(folders);
    for (const path of [...folders, ...documents.map((doc) => doc.folder)].filter(Boolean)) {
      const parts = path.split('/'); for (let i = 1; i <= parts.length; i++) result.add(parts.slice(0, i).join('/'));
    }
    return [...result].sort();
  }, [folders, documents]);
  const filtered = useMemo(() => documents.filter((doc) => (kind === 'all' || doc.kind === kind)
    && (folder === null || doc.kind === 'note' && (doc.folder === folder || doc.folder.startsWith(`${folder}/`)))
    && (!tag || doc.tags.includes(tag))
    && (!query.trim() || `${doc.title} ${doc.searchText} ${doc.tags.join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))), [documents, folder, kind, query, tag]);
  const graphDocuments = useMemo(() => selectGraphDocuments(documents, filtered, {
    showAllProblems, hideIsolated, focusId: scope === 'local' ? focus || currentId : undefined,
  }), [documents, filtered, showAllProblems, hideIsolated, scope, focus, currentId]);
  const graphLinks = knowledgeEdges(graphDocuments);
  const refresh = () => { notifyKnowledgeChanged(); router.refresh(); };
  const newNote = (title = 'Untitled') => start(async () => {
    const result = await createNote(title, folder ?? '');
    if (result.ok) { refresh(); router.push(`/notes/${result.id}`); } else setMessage(result.error);
  });
  const folderAction = (action: 'create' | 'rename' | 'delete') => start(async () => {
    const name = action === 'delete' ? folder : window.prompt(action === 'create' ? 'Folder path (e.g. Algorithms/Patterns)' : 'New folder path', action === 'rename' ? folder ?? '' : '');
    if (!name) return;
    const result = action === 'create' ? await createFolder(name) : action === 'rename' ? await renameFolder(folder!, name) : await deleteFolder(name);
    if (result.ok) { setFolder(null); refresh(); } else setMessage(result.error ?? 'Folder action failed.');
  });
  return <div className="mx-auto max-w-[1800px] space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">Notes</h1><p className="mt-1 text-xs text-muted">Connect what you learn across notes, journals, and solutions.</p></div><div className="flex gap-2"><button type="button" aria-pressed={!graph} onClick={() => { setGraph(false); setExplorerOpen(!currentId); }} className={cn('cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs', !graph ? 'bg-accent/15 text-accent' : 'text-muted')}>Documents</button><button type="button" aria-pressed={graph} onClick={() => { setGraph(true); setExplorerOpen(false); }} className={cn('cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs', graph ? 'bg-accent/15 text-accent' : 'text-muted')}>Graph</button><button type="button" disabled={pending} onClick={() => newNote()} className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">+ Note</button></div></div>
    {message && <p role="alert" className="text-sm text-rose-300">{message}</p>}
    {knowledge.error && <button type="button" onClick={() => void knowledge.refresh()} className="text-xs text-rose-300">Could not refresh documents. Retry</button>}
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside aria-label="Notes explorer" className="min-w-0 rounded-xl border border-panel-border bg-panel p-3">
        <button type="button" aria-expanded={explorerOpen} aria-controls="notes-explorer-content" onClick={() => setExplorerOpen((open) => !open)} className="flex w-full cursor-pointer items-center justify-between text-xs text-accent lg:hidden">Browse documents · {filtered.length}<span>{explorerOpen ? '▴' : '▾'}</span></button>
        <div id="notes-explorer-content" className={cn('space-y-3 max-lg:pt-3 lg:block', !explorerOpen && 'hidden')}>
        <input aria-label="Search documents" placeholder="Search titles and content…" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full rounded-lg border border-panel-border bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" />
        <div className="grid grid-cols-2 gap-2"><select aria-label="Document type" value={kind} onChange={(event) => setKind(event.target.value)} className="min-w-0 rounded border border-panel-border bg-panel p-1.5 text-xs"><option value="all">All types</option>{['note', 'journal', 'solution', 'problem'].map((item) => <option key={item}>{item}</option>)}</select><select aria-label="Filter by tag" value={tag} onChange={(event) => setTag(event.target.value)} className="min-w-0 rounded border border-panel-border bg-panel p-1.5 text-xs"><option value="">All tags / patterns</option>{tags.map((item) => <option key={item} value={item}>#{item}</option>)}</select></div>
        <div className="flex items-center justify-between text-xs"><button type="button" onClick={() => setFolder(null)} className={cn('cursor-pointer', folder === null ? 'text-accent' : 'text-muted')}>All documents · {documents.length}</button><button type="button" onClick={() => folderAction('create')} className="cursor-pointer text-accent">+ Folder</button></div>
        <div className="max-h-44 overflow-y-auto space-y-1"><button type="button" onClick={() => setFolder('')} className={cn('block cursor-pointer text-xs', folder === '' ? 'text-accent' : 'text-muted')}>Unfiled notes</button>{paths.map((path) => <button key={path} type="button" title={path} onClick={() => setFolder(path)} className={cn('block w-full cursor-pointer truncate py-1 text-left text-xs', path === folder ? 'text-accent' : 'text-muted hover:text-white')} style={{ paddingLeft: (path.split('/').length - 1) * 12 }}>▸ {path.split('/').at(-1)}</button>)}</div>
        {folder && <div className="flex gap-3 text-[11px]"><button type="button" disabled={pending} onClick={() => folderAction('rename')} className="text-accent">Rename folder</button><button type="button" disabled={pending} onClick={() => folderAction('delete')} className="text-rose-300">Delete empty folder</button></div>}
        <nav aria-label="Documents" className="max-h-64 space-y-1 overflow-y-auto border-t border-panel-border pt-2 lg:max-h-[55dvh]">{filtered.map((doc) => <Link key={doc.id} href={doc.href} className={cn('block rounded-lg px-2 py-2 text-xs hover:bg-white/5', doc.id === currentId ? 'bg-accent/15 text-accent' : 'text-slate-200')}><span className="block break-words">{doc.title}</span><span className="mt-1 block text-[10px] text-muted">{doc.kind}{doc.tags.length ? ` · ${doc.tags.map((item) => `#${item}`).join(' ')}` : ''}</span></Link>)}{!filtered.length && <p className="p-2 text-xs text-muted">No matching documents.</p>}</nav>
        </div>
      </aside>
      <section aria-label={graph ? 'Knowledge graph' : 'Note document'} className="min-w-0 rounded-xl border border-panel-border bg-panel p-4 sm:p-5">
        {graph ? <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-muted">{graphDocuments.length} documents · {graphLinks.length} {graphLinks.length === 1 ? 'link' : 'links'} · click a node to open</span><select aria-label="Graph scope" value={scope} onChange={(event) => setScope(event.target.value)} className="rounded border border-panel-border bg-panel p-1"><option value="global">Global graph</option><option value="local" disabled={!focus && !currentId}>Local graph</option></select></div><div className="flex flex-wrap gap-3 text-[10px] text-muted"><span className="text-accent">● Notes</span><span className="text-sky-400">● Journal</span><span className="text-emerald-400">● Solutions</span><span className="text-amber-300">● Problems</span></div><fieldset aria-label="Graph display" className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={showAllProblems} onChange={(event) => setShowAllProblems(event.target.checked)} className="accent-accent" />Show all problems</label>
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={hideIsolated} onChange={(event) => setHideIsolated(event.target.checked)} className="accent-accent" />Hide isolated nodes</label>
        </fieldset><p className="text-xs leading-relaxed text-muted">Lines show direct links and backlinks. Tags and problem patterns filter documents; they don’t create connections. Unlinked problems are hidden by default.</p><Graph documents={graphDocuments} focus={focus || currentId} /></div>
        : currentId ? children : <div className="flex min-h-72 flex-col items-center justify-center gap-4 text-center"><h2 className="text-lg font-semibold text-white">Your connected study notebook</h2><p className="max-w-md text-sm text-muted">Create a note or open a document. Type [[ in a text block to connect notes, journals, problems, and solutions.</p>{createTitle && <button type="button" disabled={pending} onClick={() => newNote(createTitle)} className="rounded-lg bg-accent px-3 py-2 text-sm text-white">Create “{createTitle}”</button>}</div>}
      </section>
    </div>
  </div>;
}
