'use client';
import { useRef, type ReactNode, type RefObject } from 'react';
import s from './pdf-workspace.module.css';
import { canDock, useBlockPane, useBlockPaneSlot } from './block-pane-context';
import { SourceControls, SourceFocusRegion, SourceFocusToggle } from './source-focus';
import { useWorkspacePresentation, WorkspacePresentationMenu } from './workspace-presentation';
import dynamic from 'next/dynamic';
import { useStudyDock } from './dock-context';
import { StudyDockSurface } from './dock-surface';
import { blockLabel } from '@/lib/study-notebook';
const DockWorkspace = dynamic(() => import('./dock-workspace').then(module => module.StudyDockWorkspace), { ssr: false, loading: () => <p className="p-4 text-xs text-muted">Loading workspace layout…</p> });
export function PdfWorkspaceFrame({ title, completed, total, desktop, railVisible, onRail, view, onView, onBack, onAdd, onContext, contextOpen, rail, reader, notebook, readerHeader, options, error, split, width, onWidth, dragging: draggingRef, context, inert, kind = 'pdf' }: {
  title: string; completed: number; total: number; desktop: boolean; railVisible: boolean; onRail: () => void; view: 'split' | 'source' | 'notes'; onView: (view: 'split' | 'source' | 'notes') => void;
  onBack: () => void; onAdd: () => void; onContext: () => void; contextOpen: boolean; rail: ReactNode; reader: ReactNode; notebook: ReactNode; readerHeader: ReactNode; options: ReactNode; error: string;
  split: RefObject<HTMLDivElement | null>; width: number; onWidth: (width: number) => void; dragging: RefObject<boolean>; context: ReactNode; inert: boolean; kind?: 'pdf' | 'youtube' | 'external' | 'google_docs' | 'google_sheets';
}) {
  const dock = useStudyDock();
  const docking = !!dock?.enabled;
  const presentation = useWorkspacePresentation();
  const showRail = railVisible && !(presentation?.active && presentation.hideMaterials);
  const slotRef = useBlockPaneSlot();
  const pane = useBlockPane(), sideDraggingRef = useRef(false);
  const selectedBlock = !docking ? pane?.blocks.find(block => block.id === pane.blockId) : undefined;
  const sourceWidth = pane?.sourceWidth ?? width;
  const resizeSource = pane?.sourceResize ?? onWidth;
  const remaining = selectedBlock ? 100 - pane!.sideWidth : 100;
  const baseGrid = view === 'split' && desktop ? `minmax(0,${sourceWidth * remaining / 100}fr) 6px minmax(0,${(100 - sourceWidth) * remaining / 100}fr)` : `minmax(0,${remaining}fr)`;
  const grid = selectedBlock && desktop ? `${baseGrid} 6px minmax(0,${pane!.sideWidth}fr)` : baseGrid;
  return <div data-testid="study-workspace" data-pdf-workspace={kind === 'pdf' ? '' : undefined} data-video-workspace={kind === 'youtube' ? '' : undefined} inert={inert} className={s.frame}>
    <WorkspacePresentationMenu /><header data-study-workspace-header className={s.header}><button className={`${s.button} ${s.ghost}`} onClick={onBack}>‹ Study</button><span className="h-5 w-px bg-[#232736]" /><h1 className={s.title} title={title}>{title}</h1><div className={s.progress}><div className={s.bar}><i style={{ width: `${total ? completed / total * 100 : 0}%` }} /></div><span>{completed} of {total} done</span></div><span className={s.spacer} />
      <button className={s.button} onClick={() => presentation?.setActive(true)}>Workspace only</button><SourceFocusToggle />{dock && (desktop || docking) && <button className={s.button} aria-pressed={!!docking} onClick={() => dock.setEnabled(!dock.enabled)}>{docking ? 'Fixed layout' : 'Arrange panes'}</button>}{!docking && pane && <button className={s.button} aria-pressed={!!selectedBlock} disabled={!selectedBlock && !pane.blocks.some(canDock)} onClick={() => pane.dock(selectedBlock ? null : (pane.blocks.find(block => block.type === 'board') ?? pane.blocks.find(canDock))?.id ?? null)}>Block pane</button>}<button className={`${s.button} ${s.ghost}`} aria-expanded={contextOpen} onClick={onContext}>Context</button><button className={s.button} onClick={onAdd}>＋ Add material</button>
      <button className={`${s.button} ${s.ghost} ${s.iconButton}`} aria-label={railVisible ? 'Hide materials' : 'Show materials'} aria-pressed={railVisible} onClick={onRail}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg></button>
      {!docking && <button className={`${s.button} ${s.ghost} ${s.iconButton}`} aria-label={view === 'source' ? 'Show notebook' : 'Hide notebook'} aria-pressed={view !== 'source'} onClick={() => onView(view === 'source' ? 'split' : 'source')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></svg></button>}{options}
    </header>
    {dock?.error && <p role="alert" className={s.error}>{dock.error}</p>}{error && <p role="alert" className={s.error}>{error}</p>}
    <div className={s.body}>{showRail && <>{!desktop && <button type="button" className={s.scrim} aria-label="Close materials" onClick={onRail} />}<aside aria-label="Study contents" className={s.rail}>{rail}</aside></>}
      <div className={s.main} style={{ gridTemplateColumns: grid, ...(docking ? { display: 'none' } : {}) }} ref={split}>
        <section aria-label="Study source" className={s.reader} style={view === 'notes' ? { display: 'none' } : undefined}><StudyDockSurface id="source"><SourceFocusRegion label="source" bottom={kind === 'pdf'}><SourceControls className={s.readerHeader}>{readerHeader}</SourceControls><div className={s.viewer}>{reader}</div></SourceFocusRegion></StudyDockSurface></section>
        {desktop && view === 'split' && <div role="separator" tabIndex={0} aria-label="Resize source and notes" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(sourceWidth)} className={s.resize} onPointerDown={event => { draggingRef.current = true; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { if (draggingRef.current && split.current) { const rect = split.current.getBoundingClientRect(); resizeSource(Math.max(25, Math.min(75, (event.clientX - rect.left) / (rect.width * remaining / 100) * 100))); } }} onPointerUp={event => { draggingRef.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { draggingRef.current = false; }} onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); resizeSource(event.key === 'Home' ? 25 : event.key === 'End' ? 75 : Math.max(25, Math.min(75, sourceWidth + (event.key === 'ArrowLeft' ? -2 : 2)))); }} />}
        <section aria-label="Study block notes" className={s.notebook} style={view === 'source' ? { display: 'none' } : undefined}><StudyDockSurface id="notebook">{notebook}</StudyDockSurface></section>
        {selectedBlock && pane && <>
          {desktop && <div role="separator" tabIndex={0} aria-label="Resize block pane" aria-orientation="vertical" aria-valuemin={20} aria-valuemax={50} aria-valuenow={Math.round(pane.sideWidth)} className={s.resize}
            onPointerDown={event => { sideDraggingRef.current = true; event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={event => { if (sideDraggingRef.current && split.current) { const rect = split.current.getBoundingClientRect(); pane.sideResize((rect.right - event.clientX) / rect.width * 100); } }}
            onPointerUp={event => { sideDraggingRef.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { sideDraggingRef.current = false; }}
            onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); pane.sideResize(event.key === 'Home' ? 20 : event.key === 'End' ? 50 : pane.sideWidth + (event.key === 'ArrowLeft' ? 2 : -2)); }} />}
          <aside aria-label="Block side pane" data-study-block-pane className={s.blockPane}>
            <header className={s.sideHeader}><label className="min-w-0 flex-1 text-[10px] text-muted">Block pane<select aria-label="Block in side pane" value={selectedBlock.id} className="mt-1 block w-full min-w-0 rounded border border-panel-border bg-panel p-1.5 text-xs text-slate-200" onChange={event => pane.dock(event.target.value)}>{pane.blocks.filter(canDock).map((block, index) => <option key={block.id} value={block.id}>{index + 1}. {blockLabel(block)}</option>)}</select></label><button type="button" className={s.button} aria-label="Close block pane" onClick={() => pane.dock(null)}>×</button></header>
            <div ref={slotRef} className={s.sideBody} data-study-dock />
          </aside>
        </>}
      </div>
      {docking && <DockWorkspace />}
    </div>{contextOpen && context && <div className={s.context}>{context}</div>}
  </div>;
}
