'use client';
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { NotesDockProvider } from './notes/dock-provider';
import { DockPaneSurface, useWorkspaceDock } from './workspace/dock-context';
import { useNoteDocument } from './note-document-context';
import { useRouter } from 'next/navigation';
import { createFolder, createNote, deleteFolder, renameFolder, pinNote } from '@/app/notes/actions';
import { NotesHome } from './notes-home';
import { useKnowledge, notifyKnowledgeChanged } from './knowledge-context';
import type { KnowledgeDelta } from '@/lib/knowledge-index-model';
import { useKnowledgeSearch } from './use-knowledge-search';
import { NotesContextSidebar } from './notes-context-sidebar';
import { useNotesSidebar } from './use-notes-sidebar';
import type { JournalBlock } from '@/lib/journal';
import { cn } from '@/lib/cn';

const DockLayoutWorkspace = dynamic(() => import('./workspace/dock-workspace').then(module => module.DockLayoutWorkspace), { ssr: false });
export function NotesWorkspace(props: Parameters<typeof NotesWorkspaceInner>[0]) { return <NotesDockProvider><NotesWorkspaceInner {...props} /></NotesDockProvider>; }
function NotesWorkspaceInner({ initialSnapshot, folders, initialPinnedIds = [], currentId, contextBlocks, graph: initialGraph, focus, createTitle, initialTag = '', children }: {
  initialSnapshot: KnowledgeDelta; folders: string[]; initialPinnedIds?: string[]; currentId?: string; contextBlocks?: JournalBlock[]; graph: boolean; focus?: string; createTitle?: string; initialTag?: string; children: React.ReactNode;
}) {
  const router = useRouter(), dock = useWorkspaceDock(), editor = useNoteDocument();
  const editorRef = useRef(editor);
  useEffect(() => { editorRef.current = editor; }, [editor]);
  const { setGuard } = dock;
  useEffect(() => { setGuard(async () => { const current = editorRef.current; return !current || current.ready && !current.resolving && !current.deleting && !current.recovery && (await current.flush()).ok; }); return () => setGuard(null); }, [setGuard]);
  const knowledge = useKnowledge(initialSnapshot);
  const documents = knowledge.loading ? initialSnapshot.documents : knowledge.documents;
  const [explorerOpen, setExplorerOpen] = useState(false);
  const serverPins = initialPinnedIds.join('\0');
  const [pinResult, setPinResult] = useState<{ base: string; ids: string[] } | null>(null);
  const pinnedIds = pinResult?.base === serverPins ? pinResult.ids : initialPinnedIds;
  const [query, setQuery] = useState('');
  const search = useKnowledgeSearch(query, knowledge.cursor);
  const [kind, setKind] = useState('all');
  const [folder, setFolder] = useState<string | null>(null);
  const [tag, setTag] = useState(initialTag);
  const sidebar = useNotesSidebar(initialGraph);
  const sidebarTrigger = useRef<HTMLButtonElement>(null);
  const closeSidebar = () => { if (dock.enabled) { void dock.close(sidebar.tab); return; } sidebar.close(); if (sidebar.desktop) requestAnimationFrame(() => sidebarTrigger.current?.focus()); };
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
  const filtered = useMemo(() => documents.filter((doc) => (kind === 'all' || doc.kind === kind || kind === 'note' && doc.kind === 'problem-note')
    && (folder === null || doc.kind === 'note' && (doc.folder === folder || doc.folder.startsWith(`${folder}/`)))
    && (!tag || doc.tags.includes(tag))
    && (!query.trim() || search.ids.has(doc.id))), [documents, folder, kind, query, tag, search.ids]);
  const refresh = () => { notifyKnowledgeChanged(); router.refresh(); };
  const pin = (id: string, pinned: boolean) => start(async () => {
    setMessage('');
    const result = await pinNote(id, pinned);
    if (result.ok) { setPinResult({ base: serverPins, ids: result.ids }); router.refresh(); } else setMessage(result.error);
  });
  const newNote = (title = 'Untitled') => start(async () => {
    if (dock.enabled && !await dock.guard()) return;
    const result = await createNote(title, folder ?? '');
    if (result.ok) { refresh(); router.push(`/notes/${result.id}`); } else setMessage(result.error);
  });
  const folderAction = (action: 'create' | 'rename' | 'delete') => start(async () => {
    const name = action === 'delete' ? folder : window.prompt(action === 'create' ? 'Folder path (e.g. Algorithms/Patterns)' : 'New folder path', action === 'rename' ? folder ?? '' : '');
    if (!name) return;
    const result = action === 'create' ? await createFolder(name) : action === 'rename' ? await renameFolder(folder!, name) : await deleteFolder(name);
    if (result.ok) { setFolder(null); refresh(); } else setMessage(result.error ?? 'Folder action failed.');
  });
  return <div className={cn(dock.enabled && 'flex h-[calc(100dvh-8rem)] min-h-[480px] flex-col gap-4', "mx-auto max-w-[1800px] space-y-4 lg:flex lg:h-[calc(100dvh-8rem)] lg:min-h-0 lg:flex-col lg:gap-4 lg:space-y-0")}>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">Notes</h1><p className="mt-1 text-xs text-muted">Connect what you learn across notes, journals, and solutions.</p></div><div className="flex max-w-full flex-wrap gap-2"><button type="button" aria-pressed={dock.enabled} onClick={() => { void dock.setEnabled(!dock.enabled); }} className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-muted hover:text-accent">{dock.enabled ? 'Fixed layout' : 'Arrange panes'}</button><Link href="/notes/trash" className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-muted hover:text-accent">Trash</Link>{currentId?.startsWith('note:') && <button type="button" disabled={pending} aria-pressed={pinnedIds.includes(currentId.slice(5))} onClick={() => pin(currentId.slice(5), !pinnedIds.includes(currentId.slice(5)))} className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-accent">{pinnedIds.includes(currentId.slice(5)) ? '★ Unpin note' : '☆ Pin note'}</button>}{!dock.enabled && <button ref={sidebarTrigger} type="button" aria-expanded={sidebar.open} aria-controls="notes-context-sidebar" onClick={sidebar.toggle} className={cn('cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs', sidebar.open ? 'bg-accent/15 text-accent' : 'text-muted')}>{sidebar.open ? 'Hide sidebar' : 'Show sidebar'}</button>}<button type="button" aria-pressed={sidebar.open && sidebar.tab === 'graph'} onClick={() => { if (dock.enabled) dock.open('graph'); else sidebar.show('graph'); setExplorerOpen(false); }} className={cn('cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs', sidebar.open && sidebar.tab === 'graph' ? 'bg-accent/15 text-accent' : 'text-muted')}>Graph</button><button type="button" disabled={pending} onClick={() => newNote()} className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">+ Note</button></div></div>
    {message && <p role="alert" className="text-sm text-rose-300">{message}</p>}
    {knowledge.error && <button type="button" onClick={() => void knowledge.refresh()} className="text-xs text-rose-300">Could not refresh documents. Retry</button>}
    <div data-testid="notes-workspace-layout" style={{ '--notes-context-width': `${sidebar.width}px`, ...(dock.enabled ? { display: 'none' } : {}) } as CSSProperties} className={cn('grid min-w-0 items-start gap-4 lg:min-h-0 lg:flex-1 lg:items-stretch lg:grid-cols-[240px_minmax(0,1fr)]', sidebar.desktop && sidebar.open && 'xl:grid-cols-[240px_minmax(0,1fr)_8px_var(--notes-context-width)]')}>
      <aside aria-label="Notes explorer" className="min-w-0 lg:h-full lg:min-h-0 lg:overflow-hidden rounded-xl border border-panel-border bg-panel">
        <DockPaneSurface id="explorer"><div className="flex h-full min-h-0 flex-col p-3">
        <button type="button" aria-expanded={explorerOpen} aria-controls="notes-explorer-content" onClick={() => setExplorerOpen((open) => !open)} className="flex w-full cursor-pointer items-center justify-between text-xs text-accent lg:hidden">Browse documents · {filtered.length}<span>{explorerOpen ? '▴' : '▾'}</span></button>
        <div id="notes-explorer-content" className={cn(dock.enabled && 'flex h-full min-h-0 flex-col overflow-y-auto', 'space-y-3 max-lg:pt-3 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto', !dock.enabled && !explorerOpen && 'hidden')}>
        <input aria-label="Search documents" placeholder="Search titles and content…" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full rounded-lg border border-panel-border bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" />
        <div className="grid grid-cols-2 gap-2"><select aria-label="Document type" value={kind} onChange={(event) => setKind(event.target.value)} className="min-w-0 rounded border border-panel-border bg-panel p-1.5 text-xs"><option value="all">All types</option>{['note', 'journal', 'solution', 'problem-note', 'problem', 'study'].map((item) => <option key={item} value={item}>{item === 'problem-note' ? 'Problem notes' : item === 'note' ? 'Notes' : item}</option>)}</select><select aria-label="Filter by tag" value={tag} onChange={(event) => setTag(event.target.value)} className="min-w-0 rounded border border-panel-border bg-panel p-1.5 text-xs"><option value="">All tags / patterns</option>{tags.map((item) => <option key={item} value={item}>#{item}</option>)}</select></div>
        <div className="flex items-center justify-between text-xs"><button type="button" onClick={() => setFolder(null)} className={cn('cursor-pointer', folder === null ? 'text-accent' : 'text-muted')}>All documents · {documents.length}</button><button type="button" onClick={() => folderAction('create')} className="cursor-pointer text-accent">+ Folder</button></div>
        <div className="max-h-44 overflow-y-auto space-y-1"><button type="button" onClick={() => setFolder('')} className={cn('block cursor-pointer text-xs', folder === '' ? 'text-accent' : 'text-muted')}>Unfiled notes</button>{paths.map((path) => <button key={path} type="button" title={path} onClick={() => setFolder(path)} className={cn('block w-full cursor-pointer truncate py-1 text-left text-xs', path === folder ? 'text-accent' : 'text-muted hover:text-white')} style={{ paddingLeft: (path.split('/').length - 1) * 12 }}>▸ {path.split('/').at(-1)}</button>)}</div>
        {folder && <div className="flex gap-3 text-[11px]"><button type="button" disabled={pending} onClick={() => folderAction('rename')} className="text-accent">Rename folder</button><button type="button" disabled={pending} onClick={() => folderAction('delete')} className="text-rose-300">Delete empty folder</button></div>}
        {search.loading && <p className="text-xs text-muted">Searching…</p>}{search.error && <p role="alert" className="text-xs text-rose-300">Could not search documents. Try changing your search.</p>}
        <nav aria-label="Documents" className="max-h-64 space-y-1 overflow-y-auto border-t border-panel-border pt-2 lg:max-h-none lg:min-h-32 lg:flex-1">{filtered.map((doc) => <Link key={doc.id} href={doc.href} onClick={event => { if (dock.enabled && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); void dock.guard().then(ok => { if (ok) router.push(doc.href); }); } }} className={cn('block rounded-lg px-2 py-2 text-xs hover:bg-white/5', doc.id === currentId ? 'bg-accent/15 text-accent' : 'text-slate-200')}><span className="block break-words">{doc.title}</span><span className="mt-1 block text-[10px] text-muted">{doc.kind === 'problem-note' ? 'Problem notes' : doc.kind}{doc.tags.length ? ` · ${doc.tags.map((item) => `#${item}`).join(' ')}` : ''}</span></Link>)}{!filtered.length && !search.loading && !search.error && <p className="p-2 text-xs text-muted">No matching documents.</p>}</nav>
        </div>
        </div></DockPaneSurface>
      </aside>
      <section aria-label="Note document" className="min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain rounded-xl border border-panel-border bg-panel">
        <DockPaneSurface id="editor"><div className="h-full min-h-0 overflow-y-auto p-4 sm:p-5">{currentId ? children : <NotesHome documents={query.trim() || kind !== 'all' || folder !== null || tag ? filtered : documents.filter((doc) => doc.kind === 'note' || doc.kind === 'problem-note')} pinnedIds={pinnedIds} filtered={Boolean(query.trim() || kind !== 'all' || folder !== null || tag)} pending={pending} loading={search.loading} createTitle={createTitle} onCreate={newNote} onPin={pin} />}</div></DockPaneSurface>
      </section>
      {sidebar.desktop && sidebar.open && <div role="separator" aria-label="Resize note sidebar" aria-orientation="vertical" aria-valuemin={280} aria-valuemax={520} aria-valuenow={sidebar.width} tabIndex={0} {...sidebar.separator} className="min-h-0 cursor-col-resize touch-none self-stretch rounded-full bg-panel-border/40 outline-none hover:bg-accent/30 focus:bg-accent/40" />}
      <NotesContextSidebar sourceBlocks={contextBlocks} documents={documents} candidates={filtered} focusId={currentId || focus} open={sidebar.open} desktop={sidebar.desktop} tab={sidebar.tab} onTab={sidebar.setTab} onClose={closeSidebar} />
    </div>
    {dock.enabled && <DockLayoutWorkspace />}
    {dock.error && !dock.enabled && <p role="alert" className="text-xs text-rose-300">{dock.error}</p>}
  </div>;
}
