'use client';
import type { ReactNode } from 'react';
import s from './pdf-workspace.module.css';
import { SourceControls, SourceFocusRegion, SourceFocusToggle } from './source-focus';
import { useWorkspacePresentation, WorkspacePresentationMenu } from './workspace-presentation';
import dynamic from 'next/dynamic';
import { StudyDockSurface } from './dock-surface';
const DockWorkspace = dynamic(() => import('./dock-workspace').then(module => module.StudyDockWorkspace), { ssr: false, loading: () => <p className="p-4 text-xs text-muted">Loading workspace layout…</p> });
export function PdfWorkspaceFrame({ title, completed, total, desktop, railVisible, onRail, onBack, onAdd, onContext, contextOpen, rail, reader, notebook, readerHeader, options, error, context, inert, kind = 'pdf' }: {
  title: string; completed: number; total: number; desktop: boolean; railVisible: boolean; onRail: () => void;
  onBack: () => void; onAdd: () => void; onContext: () => void; contextOpen: boolean; rail: ReactNode; reader?: ReactNode; notebook: ReactNode; readerHeader?: ReactNode; options: ReactNode; error: string;
  context: ReactNode; inert: boolean; kind?: 'topic' | 'pdf' | 'youtube' | 'external' | 'google_docs' | 'google_sheets';
}) {
  const presentation = useWorkspacePresentation();
  const showRail = railVisible && !(presentation?.active && presentation.hideMaterials);
  return <div data-testid="study-workspace" data-pdf-workspace={kind === 'pdf' ? '' : undefined} data-video-workspace={kind === 'youtube' ? '' : undefined} inert={inert} className={s.frame}>
    <WorkspacePresentationMenu /><header data-study-workspace-header className={s.header}><button className={`${s.button} ${s.ghost}`} onClick={onBack}>‹ Study</button><span className="h-5 w-px bg-[#232736]" /><h1 className={s.title} title={title}>{title}</h1><div className={s.progress}><div className={s.bar}><i style={{ width: `${total ? completed / total * 100 : 0}%` }} /></div><span>{completed} of {total} done</span></div><span className={s.spacer} />
      <button className={s.button} onClick={() => presentation?.setActive(true)}>Workspace only</button>{reader && <SourceFocusToggle />}<button className={`${s.button} ${s.ghost}`} aria-expanded={contextOpen} onClick={onContext}>Context</button><button className={s.button} onClick={onAdd}>＋ Add material</button>
      <button className={`${s.button} ${s.ghost} ${s.iconButton}`} aria-label={railVisible ? 'Hide materials' : 'Show materials'} aria-pressed={railVisible} onClick={onRail}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg></button>{options}
    </header>
    {error && <p role="alert" className={s.error}>{error}</p>}
    <div className={s.body}>{showRail && <>{!desktop && <button type="button" className={s.scrim} aria-label="Close materials" onClick={onRail} />}<aside aria-label="Study contents" className={s.rail}>{rail}</aside></>}
      <div hidden data-study-pane-store>
        {reader && <StudyDockSurface id="source"><SourceFocusRegion label="source" bottom={kind === 'pdf'}><SourceControls className={s.readerHeader}>{readerHeader}</SourceControls><div className={s.viewer}>{reader}</div></SourceFocusRegion></StudyDockSurface>}
        <StudyDockSurface id="notebook">{notebook}</StudyDockSurface>
      </div>
      <DockWorkspace />
    </div><div className={s.context} hidden={!contextOpen}>{context}</div>
  </div>;
}
