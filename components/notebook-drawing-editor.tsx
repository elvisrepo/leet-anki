'use client';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { movePaneHost } from '@/lib/study-dock-host';
import { ExcalidrawCanvas } from './excalidraw-canvas';
import type { DrawingScene } from '@/lib/excalidraw-scene';
type Bounds = Pick<CSSProperties, 'left' | 'top' | 'width' | 'height'>;
function getPane(host: HTMLElement | null) { return host?.closest<HTMLElement>('[data-study-pane], [data-workspace-pane], [aria-label="Study block notes"]'); }
function measureDrawingPane(host: HTMLElement | null): Bounds {
  const pane = getPane(host);
  if (pane && (pane.hasAttribute('data-study-pane') || pane.hasAttribute('data-workspace-pane') || window.innerWidth >= 1024)) {
    const rect = pane.getBoundingClientRect(), left = Math.max(0, rect.left), top = Math.max(0, rect.top);
    return { left, top, width: Math.max(0, Math.min(innerWidth, rect.right) - left), height: Math.max(0, Math.min(innerHeight, rect.bottom) - top) };
  }
  return { left: 8, top: 8, width: Math.max(0, innerWidth - 16), height: Math.max(0, innerHeight - 16) };
}
function isolateDrawing(host: HTMLElement | null, pane: HTMLElement | null | undefined) {
  const siblings = new Map<HTMLElement, boolean>();
  if (pane) for (let node = host; node && node !== pane; node = node.parentElement) {
    for (const sibling of node.parentElement?.children ?? []) if (sibling !== node && sibling instanceof HTMLElement) { siblings.set(sibling, sibling.inert); sibling.inert = true; }
  }
  return () => siblings.forEach((value, sibling) => { sibling.inert = value; });
}
export function NotebookDrawingEditor({ scene, title, onChange, viewKey, docked = false }: { scene: unknown; viewKey?: string; title?: string; docked?: boolean; onChange: (scene: DrawingScene) => void }) {
  const surfaceRef = useRef<HTMLDivElement>(null), hostRef = useRef<HTMLDivElement>(null), buttonRef = useRef<HTMLButtonElement>(null);
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false), [bounds, setBounds] = useState<Bounds>({});
  // A persistent portal host escapes Dockview's clipping/containing blocks without
  // remounting Excalidraw or losing its scene, selection, or undo history.
  useEffect(() => {
    const node = document.createElement('div'); surfaceRef.current = node; node.className = 'h-full min-h-0 min-w-0';
    hostRef.current?.appendChild(node);
    const frame = requestAnimationFrame(() => setSurface(node));
    return () => { cancelAnimationFrame(frame); node.remove(); };
  }, []);
  useLayoutEffect(() => {
    const target = expanded && !docked ? document.body : hostRef.current;
    const node = surfaceRef.current;
    if (node && target) { node.style.height = expanded && !docked ? '0' : '100%'; movePaneHost(node, target); }
  }, [surface, expanded, docked]);
  useEffect(() => { if (!docked || !expanded) return; const frame = requestAnimationFrame(() => setExpanded(false)); return () => cancelAnimationFrame(frame); }, [docked, expanded]);
  useEffect(() => {
    if (!expanded || docked) return;
    const host = hostRef.current, pane = getPane(host);
    // Keep the rest of this pane out of the tab order; the source pane stays usable.
    const restoreSiblings = isolateDrawing(host, pane);
    let frame = 0;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      if (pane && (pane.inert || !pane.isConnected || !pane.getBoundingClientRect().width || !pane.getBoundingClientRect().height)) { setExpanded(false); return; }
      setBounds(measureDrawingPane(hostRef.current));
    }); };
    const observer = new ResizeObserver(update); if (pane) observer.observe(pane);
    const visibility = new MutationObserver(update); if (pane) visibility.observe(pane, { attributes: true, attributeFilter: ['inert'] });
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); setExpanded(false); } };
    window.addEventListener('keydown', escape);
    buttonRef.current?.focus({ preventScroll: true });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); visibility.disconnect(); window.removeEventListener('keydown', escape); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); restoreSiblings(); };
  }, [expanded, docked]);
  return <div ref={hostRef} className={docked ? 'relative h-full min-h-0 min-w-0' : 'relative h-[420px] min-w-0'}>
    {surface && createPortal(<div data-expanded-drawing={expanded && !docked ? 'true' : 'false'} role="region" aria-label={expanded && !docked ? 'Expanded drawing editor' : 'Drawing editor'} className={`${expanded && !docked ? 'fixed z-[70]' : 'relative h-full'} flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-panel-border bg-panel`} style={expanded && !docked ? bounds : undefined}>
      {!docked && <header className="flex shrink-0 items-center justify-between gap-3 border-b border-panel-border px-3 py-2"><span className="truncate text-xs text-muted">{title || 'Drawing'}</span><button ref={buttonRef} type="button" aria-expanded={expanded} className="shrink-0 cursor-pointer rounded border border-panel-border px-2 py-1 text-xs text-accent hover:bg-accent/10" onClick={() => { if (!expanded) setBounds(measureDrawingPane(hostRef.current)); setExpanded(value => !value); }}>{expanded ? 'Return to block' : 'Expand drawing'}</button></header>}
      <div className="relative min-h-0 flex-1"><ExcalidrawCanvas viewKey={viewKey} initialScene={scene} onChange={onChange} fitContent={docked} /></div>
    </div>, surface)}
  </div>;
}
