'use client';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { BlockBody } from '../journal-reader';
import { NotebookZoomProvider } from '../notebook-zoom';
import { studyReferenceMatch, type StudyReferenceTarget, type StudyReferenceDocument } from '@/lib/study-reference';

export type StudyReferenceSnapshot = { target: StudyReferenceTarget; document?: StudyReferenceDocument; scrollTop: number };
const button = 'rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-accent/60 hover:text-white';

export function StudyReferenceReader({ target, initialDocument, initialScroll = 0, onPin, onClose }: {
  target: StudyReferenceTarget; initialDocument?: StudyReferenceDocument; initialScroll?: number;
  onPin?: (snapshot: StudyReferenceSnapshot) => void; onClose?: () => void;
}) {
  const [document, setDocument] = useState(initialDocument), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const scroll = useRef<HTMLDivElement>(null), positioned = useRef(false);
  const highlightName = `study-reference-${useId().replace(/[^\w-]/g, '')}`;
  useEffect(() => {
    if (initialDocument && attempt === 0) return;
    const controller = new AbortController();
    void fetch(`/api/knowledge/study-reference?id=${encodeURIComponent(target.id)}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load these notes.');
      if (!controller.signal.aborted) { setDocument(result); setError(''); }
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load these notes.'); });
    return () => controller.abort();
  }, [target.id, attempt, initialDocument]);
  useEffect(() => {
    const changed = () => setAttempt(value => value + 1);
    window.addEventListener('knowledge-changed', changed);
    return () => window.removeEventListener('knowledge-changed', changed);
  }, []);
  const match = document ? studyReferenceMatch(target, document.blocks) : undefined;
  useEffect(() => {
    const body = scroll.current;
    if (!document || !body) return;
    const frame = requestAnimationFrame(() => {
      // CSS ranges highlight rendered Markdown/code without changing React's DOM.
      const ranges: Range[] = [];
      const query = target.query ? new RegExp(target.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : null;
      const walker = window.document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      while (query && walker.nextNode() && ranges.length < 500) {
        const node = walker.currentNode, text = node.textContent ?? '';
        if (node.parentElement?.closest('button, style, script')) continue;
        for (const found of text.matchAll(query)) {
          const range = new Range(); range.setStart(node, found.index); range.setEnd(node, found.index + found[0].length); ranges.push(range);
          if (ranges.length >= 500) break;
        }
      }
      if ('highlights' in CSS && typeof Highlight !== 'undefined') CSS.highlights.set(highlightName, new Highlight(...ranges));
      if (!positioned.current) {
        const matched = match ? body.querySelector<HTMLElement>(`[data-reference-block="${CSS.escape(match)}"]`) : null;
        const textMatch = ranges.find(range => !matched || matched.contains(range.startContainer));
        body.scrollTop = initialScroll || (textMatch ? Math.max(0, body.scrollTop + textMatch.getBoundingClientRect().top - body.getBoundingClientRect().top - 24) : matched ? Math.max(0, matched.offsetTop - 24) : 0);
        positioned.current = true;
      }
    });
    return () => { cancelAnimationFrame(frame); if ('highlights' in CSS) CSS.highlights.delete(highlightName); };
  }, [document, target.query, match, initialScroll, highlightName]);
  const cards = Object.fromEntries(document?.cards.map(card => [card.id, card]) ?? []);
  return <section aria-label="Study reference" className="flex h-full min-h-0 min-w-0 flex-col bg-panel text-slate-200">
    <style>{`::highlight(${highlightName}) { background: #8b7cf755; color: #fff; }`}</style>
    <header className="shrink-0 border-b border-panel-border px-5 py-4">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="mb-1 text-[10px] uppercase tracking-wider text-muted">Study reference</p><h2 id={onClose ? 'study-reference-title' : undefined} className="break-words text-base font-semibold text-white">{document?.title ?? target.title}</h2></div>{onClose && <button type="button" aria-label="Close study reference" onClick={onClose} className={button}>×</button>}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">{onPin && <button type="button" onClick={() => onPin({ target, document, scrollTop: scroll.current?.scrollTop ?? 0 })} className={`${button} border-accent/40 text-accent`}>Open in pane</button>}<Link href={document?.topicHref ?? target.href} className={button}>Go to topic ↗</Link>{target.query && <span className="min-w-0 break-words text-xs text-muted">Matching “{target.query}”</span>}</div>
    </header>
    <div ref={scroll} data-testid="study-reference-content" aria-busy={!document && !error} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
      {error && <div role="alert" className="mb-4 space-y-3 rounded-lg border border-amber-400/30 p-4 text-sm text-amber-200"><p>{error}</p><button type="button" className={button} onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry loading notes</button></div>}
      {!document && !error && <p role="status" className="py-8 text-sm text-muted">Loading notes…</p>}
      {document && !document.blocks.length && <p className="py-8 text-sm text-muted">This notebook has no saved blocks yet. Open the topic to add notes.</p>}
      <NotebookZoomProvider scope={`reference:${target.id}`}><div className="space-y-5">{document?.blocks.map(block => <article key={block.id} data-reference-block={block.id} data-reference-match={block.id === match ? 'true' : undefined} className={`min-w-0 rounded-lg p-3 text-sm [overflow-wrap:anywhere] ${block.id === match ? 'bg-accent/5 ring-1 ring-accent/40' : ''}`}>
        {block.title && <h3 className="mb-2 text-sm font-semibold text-white">{block.title}</h3>}
        <BlockBody block={block} cards={cards} drawingViewKey={`reference:${target.id}:${block.id}`} />
      </article>)}</div></NotebookZoomProvider>
    </div>
    {onClose && <footer className="shrink-0 border-t border-panel-border px-5 py-2 text-[11px] text-muted">Esc to return to your problem</footer>}
  </section>;
}
