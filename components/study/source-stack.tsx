'use client';
import { useStudyDock } from './dock-context';
import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react';
import { CompanionMaterial, type CompanionMaterialHandle } from './companion-material';
import type { StudyResource } from '@/lib/study';
import type { JournalBlock } from '@/lib/journal';
import { SourceControls } from './source-focus';
import { useWorkspacePresentation, VideoSizePresets } from './workspace-presentation';
import s from './source-stack.module.css';
export const StudySourceStack = forwardRef<CompanionMaterialHandle, { primary: StudyResource; resources: StudyResource[]; children: (fitHeight: boolean) => ReactNode; onNote: (block: JournalBlock) => void; desktop: boolean }>(function StudySourceStack({ primary, resources, children, onNote, desktop }, ref) {
  const presentation = useWorkspacePresentation();
  const presetRatio = presentation?.preset.ratio, presetSequence = presentation?.preset.sequence;
  useEffect(() => { if (!presetSequence || presetRatio === undefined) return; const frame = requestAnimationFrame(() => setRatio(presetRatio)); return () => cancelAnimationFrame(frame); }, [presetRatio, presetSequence]);
  const [open, setOpen] = useState(false), [ratio, setRatio] = useState(50), [ready, setReady] = useState(false);
  const dock = useStudyDock();
  const stackRef = useRef<HTMLDivElement>(null), draggingRef = useRef(false);
  const key = `study-source-split:${primary.id}`;
  useEffect(() => { const frame = requestAnimationFrame(() => { try { const saved = Number(localStorage.getItem(key)); if (Number.isFinite(saved) && saved >= 25 && saved <= 75) setRatio(saved); } catch {} setReady(true); }); return () => cancelAnimationFrame(frame); }, [key]);
  useEffect(() => { if (ready) try { localStorage.setItem(key, String(ratio)); } catch {} }, [ready, key, ratio]);
  const split = open && desktop;
  const resize = (value: number) => setRatio(Math.max(25, Math.min(75, value)));
  if (dock?.enabled) return <div className="h-full min-h-0">{children(true)}</div>;
  return <div ref={stackRef} className={`${s.stack} ${split ? s.split : ''}`} style={split ? { gridTemplateRows: `minmax(160px,${ratio}fr) 6px minmax(200px,${100-ratio}fr)` } : undefined}>
    <div className={s.primary}>{split && <SourceControls className={s.presets}><VideoSizePresets /></SourceControls>}<div className={s.videoContent}>{children(split)}</div></div>
    {split && <div className={s.divider} role="separator" tabIndex={0} aria-label="Resize video and companion material" aria-orientation="horizontal" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(ratio)}
      onPointerDown={event => { draggingRef.current = true; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { if (draggingRef.current && stackRef.current) { const rect = stackRef.current.getBoundingClientRect(); resize((event.clientY-rect.top)/rect.height*100); } }} onPointerUp={event => { draggingRef.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { draggingRef.current = false; }}
      onKeyDown={event => { if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return; event.preventDefault(); resize(event.key === 'Home' ? 25 : event.key === 'End' ? 75 : ratio+(event.key === 'ArrowUp' ? -2 : 2)); }} />}
    <div className={`${s.secondary} ${open ? s.open : ''}`}><CompanionMaterial ref={ref} primary={primary} resources={resources} onNote={onNote} fillHeight={open} onOpenChange={setOpen} /></div>
  </div>;
});
