'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { KnowledgeDocument } from '@/lib/knowledge';

const Graph = dynamic(() => import('./knowledge-graph'), { ssr: false, loading: () => <p className="text-xs text-muted">Loading graph…</p> });

export function NotesGraphPanel({ documents, focus, children, fill = false, beforeNavigate }: { documents: KnowledgeDocument[]; focus?: string; children: ReactNode; fill?: boolean; beforeNavigate?: () => Promise<boolean> }) {
  const params = useSearchParams();
  const [expanded, setExpanded] = useState(params.get('graph') === 'expanded');
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { const url = new URL(window.location.href); url.searchParams.set('graph', '1'); window.history.replaceState(window.history.state, '', url); setExpanded(false); };
  const expand = () => { const url = new URL(window.location.href); url.searchParams.set('graph', 'expanded'); window.history.replaceState(window.history.state, '', url); setExpanded(true); };
  useEffect(() => {
    if (!expanded || !dialog.current) return;
    const element = dialog.current;
    const returnFocus = trigger.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      requestAnimationFrame(() => returnFocus?.isConnected && returnFocus.focus());
    };
  }, [expanded]);

  const controls = <div className="space-y-3">{children}</div>;
  return <>
    <div hidden={expanded} className={fill ? 'flex h-full min-h-0 flex-1 flex-col gap-3' : 'space-y-3'}>
      <div className="flex shrink-0 justify-end"><button ref={trigger} type="button" onClick={expand} aria-haspopup="dialog" className="cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs text-accent hover:bg-accent/10">Expand graph ↗</button></div>
      {controls}
      {!expanded && <div className={fill ? 'min-h-0 flex-1' : undefined}><Graph beforeNavigate={beforeNavigate} fill={fill} compact={!fill} documents={documents} focus={focus} /></div>}
      <p className="text-[11px] leading-relaxed text-muted">Lines represent direct links and backlinks. Tags filter the graph; they don’t add edges. Explorer filters apply here too.</p>
    </div>
    {expanded && createPortal(<dialog ref={dialog} aria-labelledby="expanded-knowledge-graph-title" onCancel={(event) => { event.preventDefault(); event.stopPropagation(); close(); }} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-panel p-0 text-foreground outline-none backdrop:bg-black/70">
      <div className="flex h-full min-h-0 flex-col gap-3 p-3 sm:p-5">
        <header className="flex shrink-0 items-center justify-between gap-3"><h2 id="expanded-knowledge-graph-title" className="text-lg font-semibold text-white">Knowledge graph</h2><button type="button" onClick={close} autoFocus className="cursor-pointer rounded-lg border border-panel-border px-3 py-2 text-xs text-accent hover:bg-accent/10">Close expanded graph · Esc</button></header>
        <div className="shrink-0 rounded-xl border border-panel-border bg-white/[0.02] px-4 py-3 [&_fieldset]:flex [&_fieldset]:flex-wrap [&_fieldset]:gap-x-6 [&_fieldset]:gap-y-2 [&_fieldset]:space-y-0">{controls}</div>
        <div className="min-h-0 flex-1"><Graph beforeNavigate={beforeNavigate} fill documents={documents} focus={focus} onNavigate={() => setExpanded(false)} /></div>
        <p className="shrink-0 text-[11px] text-muted">Scroll to zoom · Drag the background to pan · Click a document to open it</p>
      </div>
    </dialog>, document.body)}
  </>;
}
