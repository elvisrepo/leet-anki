'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBlockPane, useBlockPaneSlot } from './study/block-pane-context';
/** Move a stable portal host, preserving the editor instance and its undo stack. */
export function NotebookBlockSurface({ id, children }: { id: string; children: ReactNode }) {
  const pane = useBlockPane(), slotRef = useBlockPaneSlot(), hostRef = useRef<HTMLDivElement>(null), inlineRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const enabled = !!pane;
  const docked = pane?.blockId === id, hidden = !!pane?.focusId && pane.focusId !== id && !docked;
  useEffect(() => {
    if (!enabled) return;
    const node = document.createElement('div'); hostRef.current = node; node.style.minWidth = '0';
    inlineRef.current?.appendChild(node);
    const observer = new MutationObserver(() => { node.inert = !!inlineRef.current?.closest('[inert]'); });
    for (let ancestor = inlineRef.current; ancestor; ancestor = ancestor.parentElement as HTMLDivElement | null) observer.observe(ancestor, { attributes: true, attributeFilter: ['inert'] });
    node.inert = !!inlineRef.current?.closest('[inert]');
    const frame = requestAnimationFrame(() => setHost(node));
    return () => { cancelAnimationFrame(frame); observer.disconnect(); node.remove(); };
    // A portal host belongs to this block, never to its current dock destination.
  }, [enabled]);
  useLayoutEffect(() => {
    const node = hostRef.current;
    if (!node) return;
    let frame = 0, attempts = 0;
    const move = () => {
      const target = docked ? slotRef?.current : inlineRef.current;
      if (!target) { if (attempts++ < 10) frame = requestAnimationFrame(move); return; }
      if (node.parentElement !== target) {
        const active = document.activeElement instanceof HTMLElement && node.contains(document.activeElement) ? document.activeElement : null;
        const atomicTarget = target as HTMLDivElement & { moveBefore?: (node: Node, before: Node | null) => void };
        if (typeof atomicTarget.moveBefore === 'function' && node.isConnected === target.isConnected) atomicTarget.moveBefore(node, null);
        else { target.appendChild(node); active?.focus({ preventScroll: true }); }
      }
      node.style.height = docked ? '100%' : '';
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [host, docked, slotRef]);
  return <div hidden={hidden} className="min-w-0">
    {docked && <div data-docked-placeholder={id} className="rounded-lg border border-dashed border-panel-border p-4 text-xs text-muted">This block is open in the side pane.<button type="button" className="ml-2 text-accent underline" onClick={() => pane?.dock(null)}>Return to notebook</button></div>}
    <div ref={inlineRef} />
    {host ? createPortal(children, host) : children}
  </div>;
}
