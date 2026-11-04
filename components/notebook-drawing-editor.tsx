'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ExcalidrawCanvas } from './excalidraw-canvas';
import type { DrawingScene } from '@/lib/excalidraw-scene';
type Bounds = Pick<CSSProperties, 'left' | 'top' | 'width' | 'height'>;
export function NotebookDrawingEditor({ scene, title, onChange, docked = false }: { scene: unknown; title?: string; docked?: boolean; onChange: (scene: DrawingScene) => void }) {
  const hostRef = useRef<HTMLDivElement>(null), buttonRef = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false), [bounds, setBounds] = useState<Bounds>({});
  const measure = () => {
    const pane = hostRef.current?.closest<HTMLElement>('[aria-label="Study block notes"]');
    if (pane && window.innerWidth >= 1024) {
      const rect = pane.getBoundingClientRect(), left = Math.max(0, rect.left), top = Math.max(0, rect.top);
      return { left, top, width: Math.max(0, Math.min(innerWidth, rect.right) - left), height: Math.max(0, Math.min(innerHeight, rect.bottom) - top) };
    }
    return { left: 8, top: 8, width: Math.max(0, innerWidth - 16), height: Math.max(0, innerHeight - 16) };
  };
  useEffect(() => { if (!docked || !expanded) return; const frame = requestAnimationFrame(() => setExpanded(false)); return () => cancelAnimationFrame(frame); }, [docked, expanded]);
  useEffect(() => {
    if (!expanded || docked) return;
    const host = hostRef.current, pane = host?.closest<HTMLElement>('[aria-label="Study block notes"]');
    // Keep the rest of this pane out of the tab order; the source pane stays usable.
    const siblings = new Map<HTMLElement, boolean>();
    if (pane) for (let node: HTMLElement | null = host; node && node !== pane; node = node.parentElement) {
      for (const sibling of node.parentElement?.children ?? []) if (sibling !== node && sibling instanceof HTMLElement) { siblings.set(sibling, sibling.inert); sibling.inert = true; }
    }
    let frame = 0;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setBounds(measure())); };
    const observer = new ResizeObserver(update); if (pane) observer.observe(pane);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    buttonRef.current?.focus({ preventScroll: true });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); siblings.forEach((value, sibling) => { sibling.inert = value; }); };
  }, [expanded, docked]);
  return <div ref={hostRef} className={docked ? 'relative h-full min-h-0 min-w-0' : 'relative h-[420px] min-w-0'}>
    <div data-expanded-drawing={expanded && !docked ? 'true' : 'false'} role="region" aria-label={expanded && !docked ? 'Expanded drawing editor' : 'Drawing editor'} className={`${expanded && !docked ? 'fixed z-[70]' : 'relative h-full'} flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-panel-border bg-panel`} style={expanded && !docked ? bounds : undefined}>
      {!docked && <header className="flex shrink-0 items-center justify-between gap-3 border-b border-panel-border px-3 py-2"><span className="truncate text-xs text-muted">{title || 'Drawing'}</span><button ref={buttonRef} type="button" aria-expanded={expanded} className="shrink-0 cursor-pointer rounded border border-panel-border px-2 py-1 text-xs text-accent hover:bg-accent/10" onClick={() => { if (!expanded) setBounds(measure()); setExpanded(value => !value); }}>{expanded ? 'Return to block' : 'Expand drawing'}</button></header>}
      <div className="relative min-h-0 flex-1"><ExcalidrawCanvas initialScene={scene} onChange={onChange} fitContent={docked} /></div>
    </div>
  </div>;
}
