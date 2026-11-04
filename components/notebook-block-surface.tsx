'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PARK_STUDY_PANES, movePaneHost, pausePaneMedia } from '@/lib/study-dock-host';
import { useStudyDock } from './study/dock-context';
function syncInert(node: HTMLElement, inline: HTMLElement | null) {
  const owner = inline?.closest<HTMLElement>('[data-recall-blocks]');
  node.inert = !!owner?.inert || !!node.parentElement?.closest('[inert]');
}
/** Move a stable portal host, preserving the editor instance and its undo stack. */
export function NotebookBlockSurface({ id, children }: { id: string; children: ReactNode }) {
  const workspace = useStudyDock();
  const dockTarget = workspace?.slots.get(`block:${id}`);
  const hostRef = useRef<HTMLDivElement>(null), inlineRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const enabled = !!workspace;
  const docked = !!dockTarget;
  useEffect(() => {
    if (!enabled) return;
    const node = document.createElement('div'); hostRef.current = node; node.style.minWidth = '0';
    inlineRef.current?.appendChild(node);
    const observer = new MutationObserver(() => syncInert(node, inlineRef.current));
    for (let ancestor = inlineRef.current; ancestor; ancestor = ancestor.parentElement as HTMLDivElement | null) observer.observe(ancestor, { attributes: true, attributeFilter: ['inert'] });
    syncInert(node, inlineRef.current);
    const frame = requestAnimationFrame(() => setHost(node));
    return () => { cancelAnimationFrame(frame); observer.disconnect(); node.remove(); };
    // A portal host belongs to this block, never to its current dock destination.
  }, [enabled]);
  useEffect(() => {
    const park = (event: Event) => { const value = (event as CustomEvent).detail; if (value.id && value.id !== `block:${id}`) return; if (hostRef.current && inlineRef.current) { if (value.pause) pausePaneMedia(hostRef.current); movePaneHost(hostRef.current, inlineRef.current); hostRef.current.style.height = ''; } };
    window.addEventListener(PARK_STUDY_PANES, park); return () => window.removeEventListener(PARK_STUDY_PANES, park);
  }, [id]);
  useLayoutEffect(() => {
    const node = hostRef.current;
    if (!node) return;
    let frame = 0, attempts = 0;
    const move = () => {
      const target = dockTarget ?? inlineRef.current;
      if (!target) { if (attempts++ < 10) frame = requestAnimationFrame(move); return; }
      if (node.parentElement !== target) {
        const active = document.activeElement instanceof HTMLElement && node.contains(document.activeElement) ? document.activeElement : null;
        const atomicTarget = target as HTMLDivElement & { moveBefore?: (node: Node, before: Node | null) => void };
        if (typeof atomicTarget.moveBefore === 'function' && node.isConnected === target.isConnected) atomicTarget.moveBefore(node, null);
        else { target.appendChild(node); active?.focus({ preventScroll: true }); }
      }
      node.style.height = docked ? '100%' : '';
      syncInert(node, inlineRef.current);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [host, docked, dockTarget]);
  return <div className="min-w-0">
    {docked && <div data-docked-placeholder={id} className="rounded-lg border border-dashed border-panel-border p-4 text-xs text-muted">This block is open in another pane.<button type="button" className="ml-2 text-accent underline" onClick={() => { void workspace?.close(`block:${id}`); }}>Return to notebook</button></div>}
    <div ref={inlineRef} />
    {host ? createPortal(children, host) : children}
  </div>;
}
