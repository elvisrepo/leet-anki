'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Editor } from '@tiptap/core';
import { DockPaneSurface, useWorkspaceDock } from './workspace/dock-context';
import { NotesGraphPanel } from './notes-graph-panel';
import { DocumentConnections } from './document-connections';
import { useNoteDocument } from './note-document-context';
import { documentLinks, type KnowledgeDocument } from '@/lib/knowledge';
import { graphDocuments, knowledgeEdges } from '@/lib/knowledge-graph';
import { noteOutline, relatedDocuments, type NoteHeading } from '@/lib/notes-context';
import type { JournalBlock } from '@/lib/journal';
import { cn } from '@/lib/cn';

export const NOTES_CONTEXT_TABS = ['connections', 'graph', 'outline', 'properties', 'related'] as const;
export type NotesContextTab = (typeof NOTES_CONTEXT_TABS)[number];

export function NotesContextSidebar({ documents, candidates, focusId, sourceBlocks, open, desktop, tab, onTab, onClose }: {
  documents: KnowledgeDocument[]; candidates: KnowledgeDocument[]; focusId?: string; sourceBlocks?: JournalBlock[];
  open: boolean; desktop: boolean; tab: NotesContextTab; onTab: (tab: NotesContextTab) => void; onClose: () => void;
}) {
  const editor = useNoteDocument(), dock = useWorkspaceDock();
  const dialog = useRef<HTMLDialogElement>(null);
  const [scope, setScope] = useState(focusId ? 'local' : 'global');
  const [showAllProblems, setShowAllProblems] = useState(false);
  const [hideIsolated, setHideIsolated] = useState(!focusId);
  const current = useMemo(() => {
    const saved = documents.find((doc) => doc.id === focusId);
    if (!editor || focusId !== `note:${editor.note.id}`) return saved;
    const note = editor.note;
    return { id: `note:${note.id}`, kind: 'note' as const, href: `/notes/${note.id}`, searchText: '', ...saved,
      title: note.title, folder: note.folder, tags: note.tags, updatedAt: note.updatedAt,
      ...documentLinks(note.blocks, documents),
    };
  }, [documents, editor, focusId]);
  const liveDocuments = useMemo(() => current ? [...documents.filter((doc) => doc.id !== current.id), current] : documents, [documents, current]);
  const headings = useMemo(() => noteOutline(editor?.note.blocks ?? sourceBlocks ?? []), [editor?.note.blocks, sourceBlocks]);
  const related = useMemo(() => current ? relatedDocuments(current, liveDocuments) : [], [current, liveDocuments]);
  const graph = useMemo(() => graphDocuments(liveDocuments, candidates, { showAllProblems, hideIsolated, focusId: scope === 'local' ? focusId : undefined }), [liveDocuments, candidates, showAllProblems, hideIsolated, scope, focusId]);
  const links = knowledgeEdges(graph);

  useEffect(() => {
    if (dock.enabled || !open || desktop || !dialog.current) return;
    const element = dialog.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true }); };
  }, [open, desktop, dock.enabled]);

  const jump = (heading: NoteHeading) => {
    if (dock.enabled) dock.open('editor'); else if (!desktop) onClose();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const block = document.querySelector(`[data-journal-block-id="${CSS.escape(heading.blockId)}"]`);
      const headings = [...(block?.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6') ?? [])].filter((element) => element.getClientRects().length > 0);
      const target = headings[heading.index] ?? block;
      const editable = block?.querySelector<HTMLElement & { editor?: Editor }>('[contenteditable="true"]');
      if (editable?.editor && editable.getClientRects().length > 0) {
        const editor = editable.editor;
        let index = 0;
        let position: number | undefined;
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === 'heading') { if (index === heading.index) position = pos + 1; index++; }
        });
        if (position !== undefined) { editor.commands.setTextSelection(position); editor.view.focus(); }
      } else if (target instanceof HTMLElement) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }));
  };
  const trapDrawerFocus = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const element = event.currentTarget;
    const controls = [...element.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((control) => control.getClientRects().length > 0 && control.tabIndex >= 0);
    const first = controls[0], last = controls.at(-1);
    if (!first || !last) return;
    if (!element.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault(); (event.shiftKey ? last : first).focus();
    }
  };
  const utc = (date?: string) => date ? date.replace('T', ' ').slice(0, 19) + ' UTC' : '—';
  const content = <>
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-panel-border px-3 py-3">
      <div className="min-w-0"><h2 id="notes-context-title" className="text-sm font-semibold text-white">Note context</h2><p className="mt-0.5 truncate text-[11px] text-muted">{current?.title || 'Your study notebook'}</p></div>
      <button type="button" aria-label="Close note sidebar" onClick={onClose} className="shrink-0 cursor-pointer rounded px-2 py-1 text-lg text-muted hover:bg-white/5 hover:text-white">×</button>
    </div>
    <div role="tablist" aria-label="Note context tabs" className="flex shrink-0 flex-wrap gap-1 border-b border-panel-border p-2">
      {NOTES_CONTEXT_TABS.map((item, index) => <button key={item} id={`notes-context-${item}-tab`} type="button" role="tab" aria-controls={`notes-context-${item}-panel`} aria-selected={tab === item} tabIndex={tab === item ? 0 : -1}
        onClick={() => onTab(item)} onKeyDown={(event) => {
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? NOTES_CONTEXT_TABS[0] : event.key === 'End' ? NOTES_CONTEXT_TABS.at(-1)! : NOTES_CONTEXT_TABS[(index + (event.key === 'ArrowRight' ? 1 : -1) + NOTES_CONTEXT_TABS.length) % NOTES_CONTEXT_TABS.length];
          onTab(next); document.getElementById(`notes-context-${next}-tab`)?.focus();
        }} className={cn('cursor-pointer rounded-md px-2 py-1.5 text-[11px] capitalize', tab === item ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5 hover:text-white')}>{item}</button>)}
    </div>
    <div className="min-h-0 flex-1">{NOTES_CONTEXT_TABS.map(item => <div key={item} hidden={dock.enabled || tab !== item} className="h-full min-h-0">
      <DockPaneSurface id={item}>{(tab === item || dock.opened.has(item)) && <div className={cn('h-full min-h-0 overflow-y-auto p-3', dock.enabled && item === 'graph' && 'flex flex-col overflow-hidden')}>
      <div id={`notes-context-${item}-panel`} role={dock.enabled ? 'region' : 'tabpanel'} aria-label={dock.enabled ? `${item} for this note` : undefined} aria-labelledby={dock.enabled ? undefined : `notes-context-${item}-tab`} tabIndex={0} className={cn("min-w-0 outline-none", dock.enabled && item === 'graph' && 'flex min-h-0 flex-1 flex-col')}>
        {item === 'connections' && (current ? <DocumentConnections documentId={current.id} onShowGraph={() => { setScope('local'); if (dock.enabled) dock.open('graph'); else onTab('graph'); }} /> : <p className="text-xs text-muted">Open a note to see its incoming and outgoing links.</p>)}
        {item === 'graph' && <NotesGraphPanel beforeNavigate={dock.enabled ? dock.guard : undefined} fill={dock.enabled} documents={graph} focus={focusId}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-muted">{graph.length} documents · {links.length} {links.length === 1 ? 'link' : 'links'}</span><select aria-label="Graph scope" value={scope} onChange={(event) => setScope(event.target.value)} className="rounded border border-panel-border bg-panel p-1.5"><option value="local" disabled={!focusId}>Local graph</option><option value="global">Global graph</option></select></div>
          <fieldset aria-label="Graph display" className="space-y-2 text-xs text-slate-300"><label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={showAllProblems} onChange={(event) => setShowAllProblems(event.target.checked)} className="accent-accent" />Show all problems</label><label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={hideIsolated} onChange={(event) => setHideIsolated(event.target.checked)} className="accent-accent" />Hide isolated nodes</label></fieldset>
        </NotesGraphPanel>}
        {item === 'outline' && <nav aria-label="Note outline" className="space-y-1">{headings.map((heading) => <button type="button" key={heading.id} onClick={() => jump(heading)} style={{ paddingLeft: 8 + (heading.level - 1) * 12 }} className="block w-full cursor-pointer break-words rounded py-2 pr-2 text-left text-xs text-slate-300 hover:bg-white/5 hover:text-accent">{heading.text}</button>)}{!headings.length && <p className="text-xs text-muted">{editor ? 'Headings you add to your text blocks will appear here.' : 'Open a note to see its headings.'}</p>}</nav>}
        {item === 'properties' && (editor ? <div className="space-y-4">
          <p role="status" className="text-[11px] text-muted">{editor.status}</p>
          {editor.error && <p role="alert" className="text-xs text-rose-300">{editor.error} {!editor.conflict && <button type="button" onClick={() => void editor.flush()} className="underline">Retry save</button>}</p>}
          <label className="block text-xs text-muted">Title<input disabled={editor.resolving} aria-label="Note title" maxLength={200} value={editor.note.title} onChange={(event) => editor.changeTitle(event.target.value)} className="mt-1 w-full rounded border border-panel-border bg-transparent px-2 py-2 text-sm text-slate-200 outline-none focus:border-accent" /></label>
          <label className="block text-xs text-muted">Folder<input disabled={editor.resolving} aria-label="Note folder" maxLength={200} value={editor.note.folder} placeholder="Algorithms/Patterns" onChange={(event) => editor.changeFolder(event.target.value)} className="mt-1 w-full rounded border border-panel-border bg-transparent px-2 py-2 text-sm text-slate-200 outline-none focus:border-accent" /></label>
          <label className="block text-xs text-muted">Tags<input disabled={editor.resolving} aria-label="Note tags" list={`note-tags-${editor.note.id}`} value={editor.tagText} placeholder="hash-map, interview" onChange={(event) => editor.changeTags(event.target.value)} className="mt-1 w-full rounded border border-panel-border bg-transparent px-2 py-2 text-sm text-slate-200 outline-none focus:border-accent" /></label>
          <datalist id={`note-tags-${editor.note.id}`}>{editor.knownTags.map((tag) => <option key={tag} value={`${editor.tagPrefix}${tag}`} label={`#${tag}`} />)}</datalist>
          <p className="text-[11px] leading-relaxed text-muted">Reuse problem patterns to find related notes. Tags don’t create links.</p>
          <dl className="space-y-2 border-t border-panel-border pt-3 text-[11px]"><div><dt className="text-muted">Created</dt><dd className="mt-1 text-slate-300">{utc(editor.note.createdAt)}</dd></div><div><dt className="text-muted">Last saved</dt><dd className="mt-1 text-slate-300">{utc(editor.note.updatedAt)}</dd></div></dl>
          <button type="button" disabled={editor.deleting || editor.resolving} onClick={() => void editor.remove()} className="cursor-pointer rounded border border-rose-400/30 px-3 py-2 text-xs text-rose-300 disabled:opacity-40">{editor.deleting ? 'Moving…' : 'Move to Trash'}</button>
        </div> : <div className="space-y-3 text-xs text-muted">{current ? <><p>{current.kind} · {current.title}</p><p>{current.tags.map((tag) => `#${tag}`).join(' ') || 'No tags'}</p><Link className="text-accent hover:underline" href={current.href}>Open document ↗</Link></> : <p>Open a note to edit its title, folder, and tags.</p>}</div>)}
        {item === 'related' && <div className="space-y-3 text-xs"><p className="leading-relaxed text-muted">Suggestions based on shared tags and patterns. These are not graph connections; add a link when you want one.</p>{related.map(({ document, sharedTags }) => <Link key={document.id} href={document.href} className="block rounded-lg border border-panel-border p-3 hover:border-accent/50"><span className="block break-words text-slate-200">{document.title}</span><span className="mt-1 block text-[10px] text-muted">{document.kind} · {sharedTags.map((tag) => `#${tag}`).join(' ')}</span></Link>)}{!related.length && <p className="text-muted">{current?.tags.length ? 'No other unlinked documents share these tags yet.' : 'Add tags in Properties to find related notes and problems.'}</p>}</div>}
      </div>
      </div>}</DockPaneSurface>
    </div>)}</div>
  </>;
  if (dock.enabled || desktop) return <aside id="notes-context-sidebar" aria-label="Note context sidebar" hidden={dock.enabled || !open} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel">{content}</aside>;
  if (!open) return null;
  return <dialog ref={dialog} id="notes-context-sidebar" aria-labelledby="notes-context-title" onKeyDown={trapDrawerFocus} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right) onClose(); } }} className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(92vw,420px)] max-w-none border-l border-panel-border bg-panel p-0 text-foreground outline-none backdrop:bg-black/65"><div className="flex h-full min-h-0 flex-col">{content}</div></dialog>;
}
