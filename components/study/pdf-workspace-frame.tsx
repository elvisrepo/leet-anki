'use client';
import type { ReactNode, RefObject } from 'react';
import s from './pdf-workspace.module.css';
export function PdfWorkspaceFrame({ title, completed, total, desktop, railVisible, onRail, view, onView, onBack, onAdd, onContext, contextOpen, rail, reader, notebook, readerHeader, options, error, split, width, onWidth, dragging: draggingRef, context, inert, kind = 'pdf' }: {
  title: string; completed: number; total: number; desktop: boolean; railVisible: boolean; onRail: () => void; view: 'split' | 'source' | 'notes'; onView: (view: 'split' | 'source' | 'notes') => void;
  onBack: () => void; onAdd: () => void; onContext: () => void; contextOpen: boolean; rail: ReactNode; reader: ReactNode; notebook: ReactNode; readerHeader: ReactNode; options: ReactNode; error: string;
  split: RefObject<HTMLDivElement | null>; width: number; onWidth: (width: number) => void; dragging: RefObject<boolean>; context: ReactNode; inert: boolean; kind?: 'pdf' | 'youtube';
}) {
  const grid = view === 'split' && desktop ? `minmax(0,${width}fr) 6px minmax(0,${100 - width}fr)` : 'minmax(0,1fr)';
  return <div data-testid="study-workspace" data-pdf-workspace={kind === 'pdf' ? '' : undefined} data-video-workspace={kind === 'youtube' ? '' : undefined} inert={inert} className={s.frame}>
    <header className={s.header}><button className={`${s.button} ${s.ghost}`} onClick={onBack}>‹ Study</button><span className="h-5 w-px bg-[#232736]" /><h1 className={s.title} title={title}>{title}</h1><div className={s.progress}><div className={s.bar}><i style={{ width: `${total ? completed / total * 100 : 0}%` }} /></div><span>{completed} of {total} done</span></div><span className={s.spacer} />
      <button className={`${s.button} ${s.ghost}`} aria-expanded={contextOpen} onClick={onContext}>Context</button><button className={s.button} onClick={onAdd}>＋ Add material</button>
      <button className={`${s.button} ${s.ghost} ${s.iconButton}`} aria-label={railVisible ? 'Hide materials' : 'Show materials'} aria-pressed={railVisible} onClick={onRail}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg></button>
      <button className={`${s.button} ${s.ghost} ${s.iconButton}`} aria-label={view === 'source' ? 'Show notebook' : 'Hide notebook'} aria-pressed={view !== 'source'} onClick={() => onView(view === 'source' ? 'split' : 'source')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></svg></button>{options}
    </header>
    {error && <p role="alert" className={s.error}>{error}</p>}
    <div className={s.body}>{railVisible && <>{!desktop && <button type="button" className={s.scrim} aria-label="Close materials" onClick={onRail} />}<aside aria-label="Study contents" className={s.rail}>{rail}</aside></>}
      <div className={s.main} style={{ gridTemplateColumns: grid }} ref={split}>
        <section aria-label="Study source" className={s.reader} style={view === 'notes' ? { display: 'none' } : undefined}><div className={s.readerHeader}>{readerHeader}</div><div className={s.viewer}>{reader}</div></section>
        {desktop && view === 'split' && <div role="separator" tabIndex={0} aria-label="Resize source and notes" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(width)} className={s.resize} onPointerDown={event => { draggingRef.current = true; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { if (draggingRef.current && split.current) { const rect = split.current.getBoundingClientRect(); onWidth(Math.max(25, Math.min(75, (event.clientX - rect.left) / rect.width * 100))); } }} onPointerUp={event => { draggingRef.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { draggingRef.current = false; }} onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); onWidth(event.key === 'Home' ? 25 : event.key === 'End' ? 75 : Math.max(25, Math.min(75, width + (event.key === 'ArrowLeft' ? -2 : 2)))); }} />}
        <section aria-label="Study block notes" className={s.notebook} style={view === 'source' ? { display: 'none' } : undefined}>{notebook}</section>
      </div>
    </div>{contextOpen && context && <div className={s.context}>{context}</div>}
  </div>;
}
