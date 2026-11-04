'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { loadStudyCompanion, saveStudyPosition } from '@/app/study/actions';
import { studyHref, type StudyResource, type StudyUnitSummary, type StudyAnnotation } from '@/lib/study';
import { newTextBlock, type JournalBlock } from '@/lib/journal';
import { quickVideoNote } from '@/lib/study-notebook';
import { StudyVideo } from './video-source';
import { StudyGoogleSource } from './google-source';
import { isGoogleStudyKind } from '@/lib/google-study';
import { SourceControls, SourceFocusRegion } from './source-focus';
import type { PdfReaderHandle } from './pdf-reader';
const Pdf = dynamic(() => import('./pdf-reader').then(module => module.StudyPdfReader), { ssr: false, loading: () => <p className="p-4 text-xs text-muted">Loading PDF reader…</p> });
type Data = Awaited<ReturnType<typeof loadStudyCompanion>>;
export interface CompanionMaterialHandle { flush: () => Promise<boolean> }
export const CompanionMaterial = forwardRef<CompanionMaterialHandle, { fixedResourceId: string; primary: StudyResource; resources: StudyResource[]; onNote: (block: JournalBlock) => void; }>(function CompanionMaterial({ primary, resources, onNote, fixedResourceId }, ref) {
  const choices = resources.filter(item => item.kind !== 'topic' && item.id !== primary.id && (item.topicId ?? null) === (primary.topicId ?? null));
  const selectedId = fixedResourceId;
  const [data, setData] = useState<Data | null>(null), [unitId, setUnitId] = useState(''), [revision, setRevision] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const pdfRef = useRef<PdfReaderHandle>(null), pendingRef = useRef(new Map<string, { page?: number; seconds?: number; videoId?: string }>()), timerRef = useRef<ReturnType<typeof setTimeout> | null>(null), savingRef = useRef<Promise<boolean> | null>(null);
  useEffect(() => { if (!selectedId) return; let live = true; void loadStudyCompanion(primary.id, selectedId).then(value => { if (live) { setData(value); setUnitId(before => value.units.some(unit => unit.id === before) ? before : value.resource.lastUnitId && value.units.some(unit => unit.id === value.resource.lastUnitId) ? value.resource.lastUnitId : value.units[0]?.id ?? ''); setError(''); } }).catch(failure => { if (live) setError(failure instanceof Error ? failure.message : 'Could not load this material.'); }); return () => { live = false; }; }, [primary.id, selectedId, revision]);
  const opened = choices.some(item => item.id === selectedId);
  const current = data?.resource.id === selectedId && choices.some(item => item.id === selectedId) ? data : null;
  const unit = current?.units.find(item => item.id === unitId);
  const flush = (): Promise<boolean> => {
    if (savingRef.current) return savingRef.current;
    const work = (async () => { try { while (pendingRef.current.size) { const [id, patch] = pendingRef.current.entries().next().value!; const result = await saveStudyPosition(id, patch); if (!result.ok) throw new Error(result.error); if (pendingRef.current.get(id) === patch) pendingRef.current.delete(id); } return true; } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save reading position.'); return false; } })().finally(() => { savingRef.current = null; }); savingRef.current = work; return work;
  };
  useImperativeHandle(ref, () => ({ flush: async () => await pdfRef.current?.flush() !== false && await flush() }));
  useEffect(() => { const hide = () => { if (document.visibilityState === 'hidden') void flush(); }; document.addEventListener('visibilitychange', hide); return () => { if (timerRef.current) clearTimeout(timerRef.current); document.removeEventListener('visibilitychange', hide); void flush(); }; }, []);
  const position = (id: string, patch: { page?: number; seconds?: number; videoId?: string }) => { pendingRef.current.set(id, { ...pendingRef.current.get(id), ...patch }); if (timerRef.current) clearTimeout(timerRef.current); timerRef.current = setTimeout(() => void flush(), 1000); };
  const change = async (id: string) => { if (busy) return; setBusy(true); try { if (await pdfRef.current?.flush() === false || !await flush()) { setError('Save this material’s highlights and position before switching.'); return; } setError(''); setUnitId(id); } finally { setBusy(false); } };
  const annotation = (item: StudyAnnotation | null, id: string) => setData(before => before ? { ...before, annotations: [...before.annotations.filter(value => value.id !== id), ...(item ? [item] : [])] } : before);
  const cite = (text: string, page: number, annotationId?: string) => { if (!current || !unit) return; const label = current.resource.title.replace(/[\\[\]]/g, '\\$&'); onNote(newTextBlock(`> ${text.replace(/\r?\n/g, '\n> ')}\n\n[${label} · PDF page ${page}](<${studyHref(current.resource.id, unit.id, { page, annotation: annotationId })}>)`)); };
  return <SourceFocusRegion label="companion material" bottom enabled={opened}><section aria-label="Companion material" className="flex h-full min-h-0 flex-col border-t border-panel-border bg-panel">
    <SourceControls><header className="shrink-0 p-3 text-xs text-muted">{choices.find(item => item.id === selectedId)?.title || 'Material unavailable'}</header></SourceControls>
    {error && <p role="alert" className="px-3 pb-3 text-xs text-rose-300">{error}<button className="ml-2 underline" onClick={() => { void pdfRef.current?.flush(); void flush(); setRevision(before => before + 1); }}>Retry</button></p>}
    {selectedId && !current && !error && <p role="status" className="p-4 text-xs text-muted">Loading material…</p>}
    {current && unit && <><SourceControls><div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-panel-border px-3 py-2"><select aria-label="Companion chapter" disabled={busy} value={unit.id} onChange={event => void change(event.target.value)} className="min-w-0 flex-1 rounded border border-panel-border bg-panel p-1 text-xs text-slate-200">{current.units.map((item: StudyUnitSummary) => <option key={item.id} value={item.id}>{item.title}{item.pageStart ? ` · p.${item.pageStart}` : ''}</option>)}</select><a href={studyHref(current.resource.id, unit.id)} target="_blank" rel="noreferrer" className="text-xs text-accent">Open material ↗</a></div></SourceControls>
      <div className="min-h-0 flex-1 overflow-hidden border-t border-panel-border" data-study-companion-source>
        {current.resource.kind === 'pdf' ? <Pdf ref={pdfRef} compact resource={current.resource} unit={{ ...unit, blocks: [] }} annotations={current.annotations} onPosition={page => position(unit.id, { page })} onCitation={cite} onAnnotation={annotation} onInitialized={() => setRevision(before => before + 1)} /> : current.resource.kind === 'youtube' && (unit.sourceUrl || current.resource.sourceUrl) ? <div className="h-full overflow-auto p-3"><StudyVideo key={unit.id} unitId={unit.id} url={(unit.sourceUrl || current.resource.sourceUrl)!} seconds={unit.lastSeconds} videoId={unit.lastVideoId ?? undefined} onPosition={(seconds, videoId) => position(unit.id, { seconds, videoId })} onCitation={(seconds, videoId) => onNote(newTextBlock(quickVideoNote('', current.resource, unit.id, { seconds, videoId, duration: 0 }, true).trim()))} /></div> : isGoogleStudyKind(current.resource.kind) ? <StudyGoogleSource kind={current.resource.kind} url={unit.sourceUrl || current.resource.sourceUrl || ''} originalUrl={current.resource.sourceUrl} title={current.resource.title} /> : <div className="p-5"><h3 className="text-sm font-semibold">{current.resource.title}</h3><a href={unit.sourceUrl || current.resource.sourceUrl || '#'} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-accent">Open course ↗</a></div>}
      </div></>}
  </section></SourceFocusRegion>;
});
