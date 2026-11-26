'use client';
import { STUDY_VIDEO_SEEK, type StudyVideoSeek } from '@/lib/study-video-playback';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { AddMaterial } from './add-material';
import { CreateStudyTopic } from './create-topic';
import { StudyDockProvider } from './dock-context';
import { RecallLibrary } from '../recall/library';
import { CompanionMaterial } from './companion-material';
import { WorkspacePresentationProvider } from './workspace-presentation';
import { SourceFocusProvider } from './source-focus';
import { PdfWorkspaceFrame } from './pdf-workspace-frame';
import { PdfMaterialsRail } from './pdf-materials-rail';
import { PdfNotebook, type NotebookTab } from './pdf-notebook';
import { orderedStudyUnits } from '@/lib/study';
import { studyMaterials, studyResumeHref } from '@/lib/study-sequence';
import pdfStyles from './pdf-workspace.module.css';
import { StudyContents } from './study-contents';
import type { StudyResumeSummary } from '@/lib/study-sequence';
import { StudyUnitDialog } from './unit-dialog';
import { StudyNotes, type StudyNotesHandle } from './study-notes';
import { StudyContext } from './study-context';
import { RECALL_EVENT } from '../recall/events';
import { studyVideoMarkers } from '@/app/study/actions';
import { blockLabel, quickVideoNote, studyNoteSources, videoTime, type StudyVideoMarker, type StudyVideoMoment } from '@/lib/study-notebook';
import { youtubeId } from '@/lib/study';
import { StudyVideo, type StudyVideoHandle } from './video-source';
import { StudyGoogleSource } from './google-source';
import { isGoogleStudyKind } from '@/lib/google-study';
import type { PdfReaderHandle } from './pdf-reader';
import { moveMaterialToTopic, deleteStudyResource, deleteStudyUnit, moveStudyUnit, removeStudyAnnotation, renameStudyResource, saveStudyAnnotation, saveStudyPosition } from '@/app/study/actions';
import { useKnowledge, notifyKnowledgeChanged } from '../knowledge-context';
import { newTextBlock, newBoardBlock, newCodeBlock, type JournalBlock } from '@/lib/journal';
import { studyHref, type StudyResource, type StudyUnit, type StudyUnitSummary, type StudyAnnotation } from '@/lib/study';
import type { KnowledgeDelta } from '@/lib/knowledge-index-model';
import type { ProblemCard } from '@/lib/queries';
import { cn } from '@/lib/cn';
const Pdf = dynamic(() => import('./pdf-reader').then((module) => module.StudyPdfReader), { ssr: false, loading: () => <p className="p-5 text-sm text-muted">Loading PDF reader…</p> });
function subscribe(callback: () => void) { const media = matchMedia('(min-width: 1024px)'); media.addEventListener('change', callback); return () => media.removeEventListener('change', callback); }
export function StudyWorkspace({ resources, resource, units = [], topicUnits = [], unit, notesUnit, annotations: initialAnnotations = [], cards = [], initialKnowledge, page, restorePdfView, seconds, video, highlight, resumeTargets = [] }: { resources: StudyResource[]; resource?: StudyResource; resumeTargets?: StudyResumeSummary[]; units?: StudyUnitSummary[]; topicUnits?: StudyUnitSummary[]; unit?: StudyUnit; notesUnit?: StudyUnit; annotations?: StudyAnnotation[]; cards?: ProblemCard[]; initialKnowledge: KnowledgeDelta; page?: number; restorePdfView?: boolean; seconds?: number; video?: string; highlight?: string }) {
  const router = useRouter(), desktop = useSyncExternalStore(subscribe, () => matchMedia('(min-width: 1024px)').matches, () => false);
  useKnowledge(initialKnowledge);
  const [pdfRail, setPdfRail] = useState(true), [notebookTab, setNotebookTab] = useState<NotebookTab>('blocks'), [completing, setCompleting] = useState(false);
  const [editingTopic, setEditingTopic] = useState(false);
  const [add, setAdd] = useState(false), [library, setLibrary] = useState(false), [editUnit, setEditUnit] = useState<{ unit?: StudyUnitSummary } | null>(null), [context, setContext] = useState(false), [pdfEpoch, setPdfEpoch] = useState(0), [error, setError] = useState('');
  useEffect(() => {
    const reveal = (event: Event) => { if ((event as CustomEvent<StudyVideoSeek>).detail.unitId === unit?.id) { window.dispatchEvent(new Event('study-open-source-pane')); } };
    window.addEventListener(STUDY_VIDEO_SEEK, reveal); return () => window.removeEventListener(STUDY_VIDEO_SEEK, reveal);
  }, [unit?.id, desktop]);
  const [live, setLive] = useState<{ id: string; blocks: JournalBlock[] } | null>(null), [annotationChanges, setAnnotationChanges] = useState<Map<string, StudyAnnotation | null>>(new Map()), [position, setPosition] = useState<{ id: string; page: number; seconds: number } | null>(null);
  const dockFlush = useRef<{ flush(): Promise<boolean> }>(null);
  const videoPlayerRef = useRef<StudyVideoHandle>(null);
  const [videoMoment, setVideoMoment] = useState<StudyVideoMoment>();
  const [cardMarkers, setCardMarkers] = useState<Awaited<ReturnType<typeof studyVideoMarkers>>>([]);
  const onVideoMoment = useCallback((value: StudyVideoMoment) => setVideoMoment(before => before?.seconds === value.seconds && before.videoId === value.videoId && before.duration === value.duration ? before : value), []);
  useEffect(() => {
    if (resource?.kind !== 'youtube') return;
    let live = true;
    const load = () => { void studyVideoMarkers(resource.id).then(value => { if (live) setCardMarkers(value); }).catch(() => {}); };
    load(); window.addEventListener(RECALL_EVENT, load); return () => { live = false; window.removeEventListener(RECALL_EVENT, load); };
  }, [resource?.kind, resource?.id]);
  const notesPane = useRef<HTMLElement>(null);
  const notes = useRef<StudyNotesHandle>(null), pdf = useRef<PdfReaderHandle>(null);
  const [trashing, setTrashing] = useState(false);
  const trashingRef = useRef(false);
  const pendingPositions = useRef(new Map<string, { page?: number; seconds?: number; videoId?: string }>()), positionTimer = useRef<ReturnType<typeof setTimeout> | null>(null), positionSaving = useRef<Promise<boolean> | null>(null);
  const flushPositions = useCallback((): Promise<boolean> => {
    if (positionSaving.current) return positionSaving.current;
    const run = async () => {
      try { while (pendingPositions.current.size) { const [id, patch] = pendingPositions.current.entries().next().value!; const result = await saveStudyPosition(id, patch); if (!result.ok) { if (!pendingPositions.current.has(id)) continue; throw new Error(result.error); } if (pendingPositions.current.get(id) === patch) pendingPositions.current.delete(id); } return true; }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save reading position'); return false; }
    };
    const work = run().finally(() => { positionSaving.current = null; }); positionSaving.current = work; return work;
  }, []);
  useEffect(() => { const hide = () => { if (document.visibilityState === 'hidden') void flushPositions(); }; document.addEventListener('visibilitychange', hide); return () => { if (positionTimer.current) clearTimeout(positionTimer.current); document.removeEventListener('visibilitychange', hide); void flushPositions(); }; }, [flushPositions]);
  const unitId = unit?.id;
  useEffect(() => { if (unitId) { pendingPositions.current.set(unitId, pendingPositions.current.get(unitId) ?? {}); void flushPositions(); } }, [unitId, flushPositions]);
  const savePosition = (patch: { page?: number; seconds?: number; videoId?: string }) => { if (trashingRef.current) return; const current = unit; if (!current) return; setPosition((before) => ({ id: current.id, page: patch.page ?? (before?.id === current.id ? before.page : current.lastPage), seconds: patch.seconds ?? (before?.id === current.id ? before.seconds : current.lastSeconds) })); pendingPositions.current.set(current.id, { ...pendingPositions.current.get(current.id), ...patch }); if (positionTimer.current) clearTimeout(positionTimer.current); positionTimer.current = setTimeout(() => void flushPositions(), 1000); };
  const changeAnnotation = useCallback((item: StudyAnnotation | null, id: string) => setAnnotationChanges((before) => new Map(before).set(id, item)), []);
  const annotations = useMemo(() => { const all = new Map(initialAnnotations.map((item) => [item.id, item])); for (const [id, item] of annotationChanges) { if (item) all.set(id, item); else all.delete(id); } return [...all.values()].sort((a, b) => a.page - b.page); }, [initialAnnotations, annotationChanges]);
  const noteDocument = notesUnit ?? unit;
  const noteId = noteDocument?.id;
  useEffect(() => {
    const pane = notesPane.current;
    if (!pane || !noteId) return;
    const key = `study-notes-scroll:${noteId}`;
    let target = 0;
    try { target = Math.max(0, Number(sessionStorage.getItem(key)) || 0); } catch { /* Notes remain usable without browser storage. */ }
    let restoring = true;
    const stop = () => { restoring = false; observer.disconnect(); clearTimeout(timer); };
    const restore = () => { if (restoring && pane.scrollHeight >= target + pane.clientHeight) { pane.scrollTop = target; stop(); } };
    const save = () => { if (!restoring) { try { sessionStorage.setItem(key, String(pane.scrollTop)); } catch {} } };
    const observer = new ResizeObserver(restore);
    const body = pane.querySelector('[data-testid="study-notes"]');
    if (body) observer.observe(body);
    observer.observe(pane);
    const timer = setTimeout(() => { pane.scrollTop = target; stop(); }, 2500);
    const frame = requestAnimationFrame(restore);
    pane.addEventListener('scroll', save, { passive: true });
    pane.addEventListener('wheel', stop, { passive: true });
    pane.addEventListener('pointerdown', stop);
    return () => { stop(); cancelAnimationFrame(frame); pane.removeEventListener('scroll', save); pane.removeEventListener('wheel', stop); pane.removeEventListener('pointerdown', stop); };
  }, [noteId]);
  const blocks = useMemo(() => noteDocument && live?.id === noteDocument.id ? live.blocks : noteDocument?.blocks ?? [], [noteDocument, live]);
  const videoMarkers = useMemo<StudyVideoMarker[]>(() => {
    if (resource?.kind !== 'youtube' || !unit) return [];
    const defaultVideo = youtubeId(unit.sourceUrl || resource.sourceUrl || '') ?? undefined;
    const fromNotes = blocks.flatMap(block => block.type !== 'text' ? [] : studyNoteSources(block.text, resources).filter(source => source.resourceId === resource.id && source.seconds !== undefined).map((source, index) => ({ id: `${block.id}:${index}`, label: blockLabel(block), seconds: source.seconds!, videoId: source.videoId ?? defaultVideo, href: source.href, kind: 'note' as const })));
    return [...fromNotes, ...cardMarkers.filter(card => card.seconds !== null).map(card => ({ id: card.id, label: card.label, seconds: card.seconds!, videoId: card.videoId ?? defaultVideo, href: `${studyHref(resource.id, card.unitId, { seconds: card.seconds! })}${card.videoId ? `&video=${card.videoId}` : ''}`, kind: 'card' as const }))].sort((a, b) => a.seconds - b.seconds || a.id.localeCompare(b.id));
  }, [blocks, resources, resource, unit, cardMarkers]);
  const onBlocks = useCallback((id: string, next: JournalBlock[]) => setLive({ id, blocks: next }), []);
  const topics = [...new Set(resources.map((item) => item.topic).filter(Boolean))].sort();
  const activeTopic = resource?.kind === 'topic' ? resource : resources.find((item) => item.id === resource?.topicId && item.kind === 'topic');
  const showNotes = () => { window.dispatchEvent(new Event('study-open-notebook-pane')); setNotebookTab('notes'); };
  useEffect(() => {
    const show = () => { window.dispatchEvent(new CustomEvent('study-open-notebook-pane', { detail: { focus: true } })); setNotebookTab('blocks'); };
    window.addEventListener('global-search-open-block', show);
    return () => window.removeEventListener('global-search-open-block', show);
  }, [desktop]);
  const appendNote = (block: JournalBlock) => { if (!notes.current?.append(block)) setError('Open the notes pane and resolve its draft recovery before adding a quotation. Then send the selection again.'); };
  const cite = (text: string, sourcePage: number, annotation?: string, sourceUnit?: string) => { if (!resource || !unit) return; const href = studyHref(resource.id, sourceUnit ?? unit.id, { page: sourcePage, annotation }); appendNote(newTextBlock(`> ${text.replace(/\r?\n/g, '\n> ')}\n\n[${resource.title.replace(/[\[\]\\]/g, '\\$&')} · PDF page ${sourcePage}](<${href}>)\n\n`)); showNotes(); };
  const bookmark = async () => { if (!resource || !unit) return; const label = window.prompt('Bookmark name', `Page ${position?.id === unit.id ? position.page : unit.lastPage}`); if (label === null) return; const item: StudyAnnotation = { id: crypto.randomUUID(), resourceId: resource.id, unitId: unit.id, page: position?.id === unit.id ? position.page : page ?? unit.lastPage, text: label.trim().slice(0, 200) || 'Bookmark', comment: '', color: '#8b7cf7', kind: 'bookmark', data: {}, createdAt: new Date().toISOString() }; const result = await saveStudyAnnotation(item); if (result.ok) changeAnnotation(item, item.id); else setError(result.error); };
  const removeAnnotation = async (item: StudyAnnotation) => {
    if (item.kind === 'annotation' && pdf.current?.deleteAnnotation(item)) return;
    if (item.data.embeddedId) {
      const removed = { ...item, data: { ...item.data, deleted: true } };
      const result = await saveStudyAnnotation(removed);
      if (result.ok) changeAnnotation(removed, item.id);
      else setError(result.error);
      return;
    }
    const result = await removeStudyAnnotation(item.resourceId, item.id);
    if (result.ok) changeAnnotation(null, item.id); else setError(result.error);
  };
  const reload = () => { notifyKnowledgeChanged(); router.refresh(); };
  const moveToTrash = async (wholeMaterial: boolean) => {
    if (!resource || !unit || trashingRef.current) return;
    if (!window.confirm(wholeMaterial ? 'Move this material to Trash? Its PDF, notes, highlights, and progress will be kept.' : 'Move this chapter or lesson to Trash? Its notes, highlights, and progress will be kept.')) return;
    trashingRef.current = true; setTrashing(true);
    try {
      if (!notes.current || await notes.current.flush() === false || await pdf.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save pending notes, highlights, and progress before moving this item to Trash. Resolve errors in the notes or source pane.'); return; }
      const result = await (wholeMaterial ? deleteStudyResource(resource.id) : deleteStudyUnit(unit.id));
      if (!result.ok) { setError(result.error); return; }
      if (noteDocument && (wholeMaterial ? noteDocument.resourceId === resource.id : noteDocument.id === unit.id)) await notes.current?.deleted();
      if (wholeMaterial) { for (const item of units) pendingPositions.current.delete(item.id); router.push(activeTopic && activeTopic.id !== resource.id ? `/study/${activeTopic.id}` : '/study'); }
      else { pendingPositions.current.delete(unit.id); for (const item of annotations.filter((annotation) => annotation.unitId === unit.id)) changeAnnotation(null, item.id); setPdfEpoch((before) => before + 1); router.push(`/study/${resource.id}`); }
      reload();
    } catch { setError('Could not move this item to Trash. Your browser drafts are retained; try again.'); }
    finally { trashingRef.current = false; setTrashing(false); }
  };
  const manageResource = async (what: 'title' | 'topic' | 'delete') => { if (!resource) return; if (what === 'delete') { await moveToTrash(true); return; } const value = window.prompt(what === 'title' ? 'Material title' : 'Topic / collection', resource[what]); if (value === null) return; const result = await renameStudyResource(resource.id, what === 'title' ? value : resource.title, what === 'topic' ? value : resource.topic); if (result.ok) reload(); else setError(result.error); };
  const navigate = async (href: string) => { if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Resolve draft recovery or the save conflict in the notes pane before leaving this chapter. Use the recovery choices or Retry save there.'); return; } if (resource?.kind === 'youtube') { const target = new URL(href, location.origin); const time = Number(target.searchParams.get('t')); if (target.origin === location.origin && target.pathname === `/study/${resource.id}` && target.searchParams.get('unit') === unit?.id && target.searchParams.has('t') && Number.isSafeInteger(time) && time >= 0) { const request = new CustomEvent<StudyVideoSeek>(STUDY_VIDEO_SEEK, { cancelable: true, detail: { unitId: unit.id, seconds: time, videoId: target.searchParams.get('video') ?? undefined } }); if (!window.dispatchEvent(request)) { window.dispatchEvent(new Event('study-open-source-pane')); setLibrary(false); return; } } } setLibrary(false); router.push(href, { scroll: false }); };
  const openAddMaterial = async () => { if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save or resolve your topic notes before adding another material.'); return; } setAdd(true); };
  const sourceUrl = unit?.sourceUrl || resource?.sourceUrl;
  const sourceSections = orderedStudyUnits(units).map(item => item.unit);
  const nextSection = sourceSections[sourceSections.findIndex(item => item.id === unit?.id) + 1];
  const sourceMaterials = studyMaterials(resources, activeTopic?.id ?? null);
  const nextMaterial = sourceMaterials[sourceMaterials.findIndex(item => item.id === resource?.id) + 1];
  const currentPage = position?.id === unit?.id ? position!.page : page ?? unit?.lastPage ?? 1;
  const completeAndNext = async () => {
    if (!unit || !resource || completing) return; setCompleting(true);
    try {
      if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save notes and highlights before completing this section.'); return; }
      const result = await saveStudyPosition(unit.id, { completed: true });
      if (!result.ok) { setError(result.error); return; }
      if (nextSection) await navigate(studyHref(resource.id, nextSection.id, resource.kind === 'pdf' ? { page: nextSection.pageStart ?? nextSection.lastPage } : {}));
      else if (nextMaterial) await navigate(studyResumeHref(nextMaterial.id));
      reload();
    } catch { setError('Could not complete the section. Your notes are retained; try again.'); }
    finally { setCompleting(false); }
  };
  useEffect(() => {
    if (resource?.kind !== 'pdf' && resource?.kind !== 'youtube') return;
    const shortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'd' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat || event.isComposing || document.querySelector('dialog[open]')) return;
      if (event.composedPath().some(target => target instanceof HTMLElement && (target.isContentEditable || target.matches('input,textarea,select,[role=textbox]')))) return;
      if (!(event.target instanceof Element) || !event.target.closest('[aria-label="Study source"]')) return;
      event.preventDefault(); void completeAndNext();
    };
    window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut);
  });
  if (resource && resource.kind !== 'topic' && unit && noteDocument) {
    const ownerSections = (topicUnits.length ? topicUnits : units).filter(item => item.resourceId !== activeTopic?.id);
    const contextNode = <StudyContext open={context} onClose={() => setContext(false)} unit={noteDocument} sourceUnitId={unit.id} blocks={blocks} annotations={annotations} onJump={item => { window.dispatchEvent(new Event('study-open-source-pane')); requestAnimationFrame(() => requestAnimationFrame(() => pdf.current?.jump(item.page, item))); }} onQuote={item => cite(item.text || item.comment || 'Bookmark', item.page, item.id, item.unitId)} onDelete={item => void removeAnnotation(item)} beforeContentsJump={() => { setNotebookTab('blocks'); window.dispatchEvent(new Event('study-open-notebook-pane')); }} />;
    const dialogs = <><AddMaterial key={activeTopic?.id ?? 'unfiled'} open={add} onClose={() => setAdd(false)} topics={topics} collections={resources.filter(item => item.kind === 'topic')} topicId={activeTopic?.id} />{editUnit && <StudyUnitDialog key={editUnit.unit?.id ?? 'new'} resource={resource} units={units} unit={editUnit.unit} onClose={() => setEditUnit(null)} onSaved={id => { setEditUnit(null); void navigate(studyHref(resource.id, id)); reload(); }} />}{editingTopic && activeTopic && <CreateStudyTopic topic={activeTopic} onClose={() => setEditingTopic(false)} />}</>;
    const editor = <StudyNotes key={noteDocument.id} embedded ref={notes} unit={noteDocument} initialCards={cards} onBlocks={onBlocks} />;
    const notebookOptions = <details className={pdfStyles.menu}><summary aria-label="Notebook options">···</summary><div className={pdfStyles.menuBody}><button onClick={() => setNotebookTab('blocks')}>Edit all blocks</button><button onClick={() => setContext(true)}>Contents, highlights & links</button>{activeTopic && <button onClick={() => setEditingTopic(true)}>Topic settings</button>}{activeTopic && <button onClick={() => void navigate(`${studyHref(resource.id, unit.id)}${noteDocument.id === unit.id ? '' : '&notes=material'}`)}>{noteDocument.id === unit.id ? 'Back to shared topic notes' : 'Earlier material notes'}</button>}</div></details>;
    const materialOptions = <details className={pdfStyles.menu}><summary aria-label="Material actions">···</summary><div className={pdfStyles.menuBody}><label className="text-[10px] text-muted">Move material to topic<select aria-label="Move material to study topic" value={activeTopic?.id ?? ''} onChange={async event => { const topicId = event.target.value || null; if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save your topic notes before moving this material.'); return; } const result = await moveMaterialToTopic(resource.id, topicId); if (result.ok) reload(); else setError(result.error); }}><option value="">Unfiled</option>{resources.filter(item => item.kind === 'topic').map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><button onClick={() => setEditUnit({ unit })}>Chapter / lesson settings</button><button onClick={() => void saveStudyPosition(unit.id, { completed: !unit.completed }).then(result => result.ok ? reload() : setError(result.error))}>{unit.completed ? 'Mark section unread' : 'Mark section completed'}</button>{resource.kind === 'pdf' && <button onClick={() => void bookmark()}>Bookmark page</button>}<button onClick={() => void moveStudyUnit(unit.id, -1).then(result => result.ok ? reload() : setError(result.error))}>Move chapter up</button><button onClick={() => void moveStudyUnit(unit.id, 1).then(result => result.ok ? reload() : setError(result.error))}>Move chapter down</button><button onClick={() => void manageResource('title')}>Rename material</button><button onClick={() => void moveToTrash(false)}>Move section to Trash</button><button onClick={() => void moveToTrash(true)}>Move material to Trash</button><button onClick={() => void navigate('/study/trash')}>Open Trash</button></div></details>;
    return <SourceFocusProvider key={noteDocument.id} topicId={activeTopic?.id ?? resource.id}><WorkspacePresentationProvider topicId={activeTopic?.id ?? resource.id}><StudyDockProvider ownerId={noteDocument.id} resource={resource} resources={resources} blocks={blocks} flushRef={dockFlush}
      beforeChange={async () => await notes.current?.flush() !== false && await pdf.current?.flush() !== false && await flushPositions()}
      createBlock={kind => { const block = kind === 'board' ? newBoardBlock() : kind === 'code' ? newCodeBlock() : newTextBlock(); return notes.current?.append(block) ? block : null; }}
      renderCards={() => <RecallLibrary studyResourceId={noteDocument.resourceId} defaultOpen />}
      renderMaterial={(resourceId, ref) => <CompanionMaterial key={resourceId} ref={ref} fixedResourceId={resourceId} primary={resource} resources={resources} onNote={block => { appendNote(block); showNotes(); }} />}
    ><PdfWorkspaceFrame kind={resource.kind} title={activeTopic?.title ?? resource.title} completed={ownerSections.filter(item => item.completed).length} total={ownerSections.length} desktop={desktop} railVisible={desktop ? pdfRail : library} onRail={() => desktop ? setPdfRail(before => !before) : setLibrary(before => !before)} onBack={() => void navigate('/study')} onAdd={() => void openAddMaterial()} contextOpen={context} onContext={() => setContext(before => !before)} options={materialOptions} error={error} context={contextNode} inert={trashing}
      rail={<PdfMaterialsRail resources={resources} topic={activeTopic} resource={resource} units={topicUnits.length ? topicUnits : units} currentUnitId={unit.id} page={currentPage} targets={resumeTargets} navigate={navigate} onError={setError} onAdd={() => void openAddMaterial()} onSection={() => setEditUnit({})} markers={videoMarkers} moment={videoMoment} />}
      readerHeader={<><div className={pdfStyles.readerTitle}><h2 title={resource.title}>{resource.title}</h2><p>{unit.title} · {resource.kind === 'youtube' ? videoTime(videoMoment?.seconds ?? seconds ?? unit.lastSeconds) : `p.${currentPage}${resource.pageCount ? ` of ${resource.pageCount}` : ''}`} </p></div><button className={`${pdfStyles.button} ${pdfStyles.primary}`} onClick={() => void completeAndNext()} disabled={completing || unit.completed && !nextSection && !nextMaterial} title="Mark section done and continue (D while reading)">{completing ? 'Saving…' : nextSection || nextMaterial ? 'Mark done & next' : unit.completed ? 'Completed' : 'Mark done'}</button></>}
      reader={resource.kind === 'youtube' && sourceUrl ? <StudyVideo fitHeight ref={videoPlayerRef} workspace key={unit.id} unitId={unit.id} url={sourceUrl} autoPlay={seconds !== undefined} seconds={seconds ?? unit.lastSeconds} videoId={video ?? unit.lastVideoId ?? undefined} onMoment={onVideoMoment} onPosition={(next, videoId) => savePosition({ seconds: next, videoId })} markers={videoMarkers} onMarker={href => void navigate(href)} onCitation={() => { showNotes(); requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[aria-label="Write a note at this moment"]')?.focus()); }} onBlock={value => { const block = newTextBlock(quickVideoNote('', resource, unit.id, value, true).trim()); if (!notes.current?.append(block)) { setError('Open Blocks and resolve draft recovery before adding a timestamp block.'); return; } setNotebookTab('blocks'); window.dispatchEvent(new Event('study-open-notebook-pane')); requestAnimationFrame(() => requestAnimationFrame(() => { const node = document.querySelector<HTMLElement>(`[data-journal-block-id="${CSS.escape(block.id)}"]`); node?.scrollIntoView({ block: 'nearest' }); node?.querySelector<HTMLButtonElement>('button[aria-label="Edit block"]')?.click(); })); }} /> : resource.kind === 'pdf' ? <Pdf key={pdfEpoch} ref={pdf} compact resource={resource} unit={unit} annotations={annotations} restoreView={restorePdfView} initialPage={page} initialHighlight={highlight} onPosition={next => savePosition({ page: next })} onCitation={cite} onAnnotation={changeAnnotation} onInitialized={reload} /> : isGoogleStudyKind(resource.kind) ? <StudyGoogleSource kind={resource.kind} url={sourceUrl ?? ''} originalUrl={resource.sourceUrl} title={resource.title} /> : <div className="h-full overflow-auto p-5"><h2 className="text-lg font-semibold">{resource.title}</h2><p className="my-4 text-sm text-muted">Open the source and keep your notes beside it.</p>{sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" className="text-sm text-accent underline">Open source ↗</a>}</div>}
      notebook={<PdfNotebook key={`${noteDocument.id}:${resource.id}`} resource={resource} topic={activeTopic} sourceUnit={unit} noteDocument={noteDocument} page={currentPage} resources={resources} blocks={blocks} cards={cards} tab={notebookTab} onTab={setNotebookTab} editor={editor} notes={notes} scrollRef={notesPane} navigate={navigate} options={notebookOptions} moment={videoMoment} getMoment={() => videoPlayerRef.current?.moment() ?? null} />}
    />{dialogs}</StudyDockProvider></WorkspacePresentationProvider></SourceFocusProvider>;
  }
  return <div data-testid="study-workspace" inert={trashing} className="w-full space-y-4 lg:flex lg:h-[calc(100dvh-8rem-var(--focus-bar-height,0px))] lg:min-h-0 lg:flex-col lg:gap-4 lg:space-y-0"><header className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">{activeTopic?.title ?? 'Study'}</h1><p className="mt-1 text-xs text-muted">{activeTopic?.description || 'Read, watch, and build your understanding.'}</p></div><div className="flex flex-wrap gap-2"><Link href="/study/trash" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted">Trash</Link><button type="button" aria-expanded={library} onClick={() => setLibrary(!library)} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted lg:hidden">{library ? 'Hide library' : 'Library'}</button>{unit && <button type="button" aria-expanded={context} onClick={() => setContext(!context)} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted">{context ? 'Hide context' : 'Context'}</button>}<button type="button" onClick={() => void openAddMaterial()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">+ Add material</button></div></header>{error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
  {resource?.kind === 'topic' && <div className="flex items-center justify-between rounded-xl border border-panel-border bg-panel p-3"><h2 className="text-sm font-semibold">Topic notebook</h2><div className="flex gap-3"><button type="button" onClick={() => setEditingTopic(true)} className="text-xs text-accent">Topic settings</button><button type="button" onClick={() => void manageResource('title')} className="text-xs text-muted">Rename</button><button type="button" onClick={() => void manageResource('delete')} className="text-xs text-rose-300">Move to Trash</button></div></div>}
  <div className="grid min-w-0 items-start gap-4 lg:min-h-0 lg:flex-1 lg:items-stretch lg:grid-cols-[220px_minmax(0,1fr)]">
    <aside aria-label="Study contents" className={cn('min-w-0 space-y-3 rounded-xl border border-panel-border bg-panel p-3 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-hidden', !library && resource && 'max-lg:hidden')}><StudyContents resources={resources} topic={activeTopic} resource={resource} units={topicUnits.length ? topicUnits : units} currentUnitId={unit?.id} navigate={navigate} onError={setError} onAdd={() => void openAddMaterial()} onSection={() => setEditUnit({})} /></aside>
    {!resource || !unit ? <section className="flex min-h-[60dvh] flex-col items-center justify-center rounded-xl border border-dashed border-panel-border p-8 text-center"><h2 className="text-xl font-semibold text-white">Your study library</h2><p className="mt-3 max-w-md text-sm leading-relaxed text-muted">Upload a PDF book, add a YouTube video or playlist, or organize an external course. Keep chapter notes, drawings, and experiments beside the source.</p><button type="button" onClick={() => void openAddMaterial()} className="mt-5 rounded-lg bg-accent px-4 py-2 text-sm text-white">Add your first material</button></section> : <section ref={notesPane} aria-label="Topic notebook" className="min-h-[440px] min-w-0 overflow-y-auto rounded-xl border border-panel-border bg-panel p-3 lg:h-full lg:min-h-0">{noteDocument && <StudyNotes key={noteDocument.id} ref={notes} unit={noteDocument} initialCards={cards} onBlocks={onBlocks} />}</section>}
    {unit && noteDocument && <StudyContext open={context} onClose={() => setContext(false)} unit={noteDocument} sourceUnitId={unit.id} blocks={blocks} annotations={annotations} onJump={item => pdf.current?.jump(item.page, item)} onQuote={item => cite(item.text || item.comment || 'Bookmark', item.page, item.id, item.unitId)} onDelete={item => void removeAnnotation(item)} beforeContentsJump={showNotes} />}
  </div><AddMaterial key={activeTopic?.id ?? 'unfiled'} open={add} onClose={() => setAdd(false)} topics={topics} collections={resources.filter((item) => item.kind === 'topic')} topicId={activeTopic?.id} />{editUnit && resource && <StudyUnitDialog key={editUnit.unit?.id ?? 'new'} resource={resource} units={units} unit={editUnit.unit} onClose={() => setEditUnit(null)} onSaved={(id) => { setEditUnit(null); router.push(studyHref(resource.id, id)); reload(); }} />}{editingTopic && resource?.kind === 'topic' && <CreateStudyTopic topic={resource} onClose={() => setEditingTopic(false)} />}</div>;
}
