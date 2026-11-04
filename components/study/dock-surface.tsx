'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PARK_STUDY_PANES, movePaneHost, pausePaneMedia } from '@/lib/study-dock-host';
import { useStudyDock } from './dock-context';
/** One persistent host per source/editor. Docking moves its DOM, never copies its data. */
export function StudyDockSurface({ id, children }: { id: string; children: ReactNode }) {
  const dock = useStudyDock(), inline = useRef<HTMLDivElement>(null), nodeRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = document.createElement('div'); nodeRef.current = node;
    node.style.cssText = 'height:100%;min-height:0;min-width:0;display:flex;flex-direction:column;';
    inline.current?.appendChild(node);
    const park = (event: Event) => { const value = (event as CustomEvent).detail; if (value.id && value.id !== id) return; if (value.pause) pausePaneMedia(node); if (inline.current) movePaneHost(node, inline.current); };
    window.addEventListener(PARK_STUDY_PANES, park);
    const frame = requestAnimationFrame(() => setHost(node));
    return () => { window.removeEventListener(PARK_STUDY_PANES, park); cancelAnimationFrame(frame); node.remove(); };
  }, [id]);
  const target = dock?.enabled ? dock.slots.get(id) : null;
  useLayoutEffect(() => {
    const node = nodeRef.current, destination = target ?? inline.current;
    if (!node || !destination || node.parentElement === destination) return;
    movePaneHost(node, destination);
  }, [host, target]);
  return <div ref={inline} className="h-full min-h-0 min-w-0">{host ? createPortal(children, host) : null}</div>;
}
