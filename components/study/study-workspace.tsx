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
import type { CompanionMaterialHandle } from './companion-material';
import { StudySourceStack } from './source-stack';
import { WorkspacePresentationProvider } from './workspace-presentation';
import { SourceFocusProvider } from './source-focus';
import { StudyBlockPaneProvider } from './block-pane-context';
import { PdfWorkspaceFrame } from './pdf-workspace-frame';
import { PdfMaterialsRail } from './pdf-materials-rail';
import { PdfNotebook, type NotebookTab } from './pdf-notebook';
import { orderedStudyUnits } from '@/lib/study';
import { studyMaterials, studyResumeHref } from '@/lib/study-sequence';
import pdfStyles from './pdf-workspace.module.css';
import { StudyContents } from './study-contents';
import { StudyMaterialNavigation } from './study-material-navigation';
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
export function StudyWorkspace({ resources, resource, units = [], topicUnits = [], unit, notesUnit, annotations: initialAnnotations = [], cards = [], initialKnowledge, page, seconds, video, highlight, resumeTargets = [] }: { resources: StudyResource[]; resource?: StudyResource; resumeTargets?: StudyResumeSummary[]; units?: StudyUnitSummary[]; topicUnits?: StudyUnitSummary[]; unit?: StudyUnit; notesUnit?: StudyUnit; annotations?: StudyAnnotation[]; cards?: ProblemCard[]; initialKnowledge: KnowledgeDelta; page?: number; seconds?: number; video?: string; highlight?: string }) {
  const router = useRouter(), desktop = useSyncExternalStore(subscribe, () => matchMedia('(min-width: 1024px)').matches, () => false);
  useKnowledge(initialKnowledge);
  const [pdfRail, setPdfRail] = useState(true), [notebookTab, setNotebookTab] = useState<NotebookTab>('blocks'), [completing, setCompleting] = useState(false);
  const [editingTopic, setEditingTopic] = useState(false);
  const [add, setAdd] = useState(false), [library, setLibrary] = useState(false), [editUnit, setEditUnit] = useState<{ unit?: StudyUnitSummary } | null>(null), [context, setContext] = useState(false), [pdfEpoch, setPdfEpoch] = useState(0), [view, setView] = useState<'split' | 'source' | 'notes'>('split'), [width, setWidth] = useState(resource?.kind === 'pdf' || resource?.kind === 'youtube' ? 65 : 50), [error, setError] = useState('');
  useEffect(() => {
    const reveal = (event: Event) => { if ((event as CustomEvent<StudyVideoSeek>).detail.unitId === unit?.id) { setView(desktop ? 'split' : 'source'); window.dispatchEvent(new Event('study-open-source-pane')); } };
    window.addEventListener(STUDY_VIDEO_SEEK, reveal); return () => window.removeEventListener(STUDY_VIDEO_SEEK, reveal);
  }, [unit?.id, desktop]);
  const [live, setLive] = useState<{ id: string; blocks: JournalBlock[] } | null>(null), [annotationChanges, setAnnotationChanges] = useState<Map<string, StudyAnnotation | null>>(new Map()), [position, setPosition] = useState<{ id: string; page: number; seconds: number } | null>(null);
  const dockFlush = useRef<{ flush(): Promise<boolean> }>(null);
  const companionRef = useRef<CompanionMaterialHandle>(null);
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
  const notes = useRef<StudyNotesHandle>(null), pdf = useRef<PdfReaderHandle>(null), split = useRef<HTMLDivElement>(null), dragging = useRef(false);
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
  const isOverview = resource?.kind === 'topic';
  const mobileView = view === 'split' ? 'source' : view;
  const showNotes = () => { window.dispatchEvent(new Event('study-open-notebook-pane')); setNotebookTab('notes'); if (!desktop) setView('notes'); else if (view === 'source') setView('split'); };
  useEffect(() => {
    const show = () => { window.dispatchEvent(new CustomEvent('study-open-notebook-pane', { detail: { focus: true } })); setNotebookTab('blocks'); setView((current) => desktop ? current === 'source' ? 'split' : current : 'notes'); };
    window.addEventListener('global-search-open-block', show);
    return () => window.removeEventListener('global-search-open-block', show);
  }, [desktop]);
  const appendNote = (block: JournalBlock) => { if (!notes.current?.append(block)) setError('Open the notes pane and resolve its draft recovery before adding a quotation. Then send the selection again.'); };
  const cite = (text: string, sourcePage: number, annotation?: string, sourceUnit?: string) => { if (!resource || !unit) return; const href = studyHref(resource.id, sourceUnit ?? unit.id, { page: sourcePage, annotation }); appendNote(newTextBlock(`> ${text.replace(/\r?\n/g, '\n> ')}\n\n[${resource.title.replace(/[\[\]\\]/g, '\\$&')} · PDF page ${sourcePage}](<${href}>)\n\n`)); showNotes(); };
  const bookmark = async () => { if (!resource || !unit) return; const label = window.prompt('Bookmark name', `Page ${position?.id === unit.id ? position.page : unit.lastPage}`); if (label === null) return; const item: StudyAnnotation = { id: crypto.randomUUID(), resourceId: resource.id, unitId: unit.id, page: position?.id === unit.id ? position.page : page ?? unit.lastPage, text: label.trim().slice(0, 200) || 'Bookmark', comment: '', color: '#8b7cf7', kind: 'bookmark', data: {}, createdAt: new Date().toISOString() }; const result = await saveStudyAnnotation(item); if (result.ok) changeAnnotation(item, item.id); else setError(result.error); };
  const removeAnnotation = async (item: StudyAnnotation) => { if (item.kind === 'annotation') pdf.current?.deleteAnnotation(item); const result = await removeStudyAnnotation(item.resourceId, item.id); if (result.ok) changeAnnotation(null, item.id); else setError(result.error); };
  const reload = () => { notifyKnowledgeChanged(); router.refresh(); };
  const moveToTrash = async (wholeMaterial: boolean) => {
    if (!resource || !unit || trashingRef.current) return;
    if (!window.confirm(wholeMaterial ? 'Move this material to Trash? Its PDF, notes, highlights, and progress will be kept.' : 'Move this chapter or lesson to Trash? Its notes, highlights, and progress will be kept.')) return;
    trashingRef.current = true; setTrashing(true);
    try {
      if (!notes.current || await notes.current.flush() === false || await pdf.current?.flush() === false || await companionRef.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save pending notes, highlights, and progress before moving this item to Trash. Resolve errors in the notes or source pane.'); return; }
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
  const navigate = async (href: string) => { if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await companionRef.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Resolve draft recovery or the save conflict in the notes pane before leaving this chapter. Use the recovery choices or Retry save there.'); return; } if (resource?.kind === 'youtube') { const target = new URL(href, location.origin); const time = Number(target.searchParams.get('t')); if (target.origin === location.origin && target.pathname === `/study/${resource.id}` && target.searchParams.get('unit') === unit?.id && target.searchParams.has('t') && Number.isSafeInteger(time) && time >= 0) { const request = new CustomEvent<StudyVideoSeek>(STUDY_VIDEO_SEEK, { cancelable: true, detail: { unitId: unit.id, seconds: time, videoId: target.searchParams.get('video') ?? undefined } }); if (!window.dispatchEvent(request)) { setView('split'); setLibrary(false); return; } } } setLibrary(false); router.push(href, { scroll: false }); };
  const openAddMaterial = async () => { if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await companionRef.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save or resolve your topic notes before adding another material.'); return; } setAdd(true); };
  const sourceUrl = unit?.sourceUrl || resource?.sourceUrl;
  const sourceSections = orderedStudyUnits(units).map(item => item.unit);
  const nextSection = sourceSections[sourceSections.findIndex(item => item.id === unit?.id) + 1];
  const sourceMaterials = studyMaterials(resources, activeTopic?.id ?? null);
  const nextMaterial = sourceMaterials[sourceMaterials.findIndex(item => item.id === resource?.id) + 1];
  const currentPage = position?.id === unit?.id ? position!.page : page ?? unit?.lastPage ?? 1;
  const completeAndNext = async () => {
    if (!unit || !resource || completing) return; setCompleting(true);
    try {
      if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await companionRef.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save notes and highlights before completing this section.'); return; }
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
    const contextNode = <StudyContext open={context} onClose={() => setContext(false)} unit={noteDocument} sourceUnitId={unit.id} blocks={blocks} annotations={annotations} onJump={item => { setView('split'); requestAnimationFrame(() => requestAnimationFrame(() => pdf.current?.jump(item.page, item))); }} onQuote={item => cite(item.text || item.comment || 'Bookmark', item.page, item.id, item.unitId)} onDelete={item => void removeAnnotation(item)} beforeContentsJump={() => { setNotebookTab('blocks'); if (view === 'source') setView('split'); }} />;
    const dialogs = <><AddMaterial key={activeTopic?.id ?? 'unfiled'} open={add} onClose={() => setAdd(false)} topics={topics} collections={resources.filter(item => item.kind === 'topic')} topicId={activeTopic?.id} />{editUnit && <StudyUnitDialog key={editUnit.unit?.id ?? 'new'} resource={resource} units={units} unit={editUnit.unit} onClose={() => setEditUnit(null)} onSaved={id => { setEditUnit(null); void navigate(studyHref(resource.id, id)); reload(); }} />}{editingTopic && activeTopic && <CreateStudyTopic topic={activeTopic} onClose={() => setEditingTopic(false)} />}</>;
    const editor = <StudyNotes key={noteDocument.id} embedded ref={notes} unit={noteDocument} initialCards={cards} onBlocks={onBlocks} />;
    const notebookOptions = <details className={pdfStyles.menu}><summary aria-label="Notebook options">···</summary><div className={pdfStyles.menuBody}><button onClick={() => setNotebookTab('blocks')}>Edit all blocks</button><button onClick={() => setContext(true)}>Contents, highlights & links</button>{activeTopic && <button onClick={() => setEditingTopic(true)}>Topic settings</button>}{activeTopic && <button onClick={() => void navigate(`${studyHref(resource.id, unit.id)}${noteDocument.id === unit.id ? '' : '&notes=material'}`)}>{noteDocument.id === unit.id ? 'Back to shared topic notes' : 'Earlier material notes'}</button>}</div></details>;
    const materialOptions = <details className={pdfStyles.menu}><summary aria-label="Material actions">···</summary><div className={pdfStyles.menuBody}><label className="text-[10px] text-muted">Move material to topic<select aria-label="Move material to study topic" value={activeTopic?.id ?? ''} onChange={async event => { const topicId = event.target.value || null; if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await companionRef.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save your topic notes before moving this material.'); return; } const result = await moveMaterialToTopic(resource.id, topicId); if (result.ok) reload(); else setError(result.error); }}><option value="">Unfiled</option>{resources.filter(item => item.kind === 'topic').map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="text-[10px] text-muted">Pane view<select aria-label="Study pane view" value={view} onChange={event => setView(event.target.value as typeof view)}><option value="split">Source + Notes</option><option value="source">Read pane</option><option value="notes">Notes pane</option></select></label><button onClick={() => setEditUnit({ unit })}>Chapter / lesson settings</button><button onClick={() => void saveStudyPosition(unit.id, { completed: !unit.completed }).then(result => result.ok ? reload() : setError(result.error))}>{unit.completed ? 'Mark section unread' : 'Mark section completed'}</button>{resource.kind === 'pdf' && <button onClick={() => void bookmark()}>Bookmark page</button>}<button onClick={() => void moveStudyUnit(unit.id, -1).then(result => result.ok ? reload() : setError(result.error))}>Move chapter up</button><button onClick={() => void moveStudyUnit(unit.id, 1).then(result => result.ok ? reload() : setError(result.error))}>Move chapter down</button><button onClick={() => void manageResource('title')}>Rename material</button><button onClick={() => void moveToTrash(false)}>Move section to Trash</button><button onClick={() => void moveToTrash(true)}>Move material to Trash</button><button onClick={() => void navigate('/study/trash')}>Open Trash</button></div></details>;
    return <SourceFocusProvider key={noteDocument.id} topicId={activeTopic?.id ?? resource.id}><WorkspacePresentationProvider topicId={activeTopic?.id ?? resource.id}><StudyBlockPaneProvider key={noteDocument.id} ownerId={noteDocument.id} blocks={blocks}><StudyDockProvider ownerId={noteDocument.id} resource={resource} resources={resources} blocks={blocks} flushRef={dockFlush}
      beforeChange={async () => await notes.current?.flush() !== false && await pdf.current?.flush() !== false && await companionRef.current?.flush() !== false && await flushPositions()}
      createBlock={kind => { const block = kind === 'board' ? newBoardBlock() : kind === 'code' ? newCodeBlock() : newTextBlock(); return notes.current?.append(block) ? block : null; }}
      renderCards={() => <RecallLibrary studyResourceId={noteDocument.resourceId} defaultOpen />}
      renderMaterial={(resourceId, ref) => <CompanionMaterial key={resourceId} ref={ref} fixedResourceId={resourceId} primary={resource} resources={resources} fillHeight onNote={block => { appendNote(block); showNotes(); }} />}
    ><PdfWorkspaceFrame kind={resource.kind} title={activeTopic?.title ?? resource.title} completed={ownerSections.filter(item => item.completed).length} total={ownerSections.length} desktop={desktop} railVisible={desktop ? pdfRail : library} onRail={() => desktop ? setPdfRail(before => !before) : setLibrary(before => !before)} view={view} onView={setView} onBack={() => void navigate('/study')} onAdd={() => void openAddMaterial()} contextOpen={context} onContext={() => setContext(before => !before)} options={materialOptions} error={error} split={split} width={width} onWidth={setWidth} dragging={dragging} context={contextNode} inert={trashing}
      rail={<PdfMaterialsRail resources={resources} topic={activeTopic} resource={resource} units={topicUnits.length ? topicUnits : units} currentUnitId={unit.id} page={currentPage} targets={resumeTargets} navigate={navigate} onError={setError} onAdd={() => void openAddMaterial()} onSection={() => setEditUnit({})} markers={videoMarkers} moment={videoMoment} />}
      readerHeader={<><div className={pdfStyles.readerTitle}><h2 title={resource.title}>{resource.title}</h2><p>{unit.title} · {resource.kind === 'youtube' ? videoTime(videoMoment?.seconds ?? seconds ?? unit.lastSeconds) : `p.${currentPage}${resource.pageCount ? ` of ${resource.pageCount}` : ''}`} </p></div><button className={`${pdfStyles.button} ${pdfStyles.primary}`} onClick={() => void completeAndNext()} disabled={completing || unit.completed && !nextSection && !nextMaterial} title="Mark section done and continue (D while reading)">{completing ? 'Saving…' : nextSection || nextMaterial ? 'Mark done & next' : unit.completed ? 'Completed' : 'Mark done'}</button></>}
      reader={resource.kind === 'youtube' && sourceUrl ? <StudySourceStack ref={companionRef} desktop={desktop} primary={resource} resources={resources} onNote={block => { appendNote(block); showNotes(); }}>{fitHeight => <StudyVideo fitHeight={fitHeight} ref={videoPlayerRef} workspace key={unit.id} unitId={unit.id} url={sourceUrl} autoPlay={seconds !== undefined} seconds={seconds ?? unit.lastSeconds} videoId={video ?? unit.lastVideoId ?? undefined} onMoment={onVideoMoment} onPosition={(next, videoId) => savePosition({ seconds: next, videoId })} markers={videoMarkers} onMarker={href => void navigate(href)} onCitation={() => { showNotes(); requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[aria-label="Write a note at this moment"]')?.focus()); }} onBlock={value => { const block = newTextBlock(quickVideoNote('', resource, unit.id, value, true).trim()); if (!notes.current?.append(block)) { setError('Open Blocks and resolve draft recovery before adding a timestamp block.'); return; } setNotebookTab('blocks'); setView('split'); requestAnimationFrame(() => requestAnimationFrame(() => { const node = document.querySelector<HTMLElement>(`[data-journal-block-id="${CSS.escape(block.id)}"]`); node?.scrollIntoView({ block: 'nearest' }); node?.querySelector<HTMLButtonElement>('button[aria-label="Edit block"]')?.click(); })); }} />}</StudySourceStack> : resource.kind === 'pdf' ? <Pdf key={pdfEpoch} ref={pdf} compact resource={resource} unit={unit} annotations={annotations} initialPage={page} initialHighlight={highlight} onPosition={next => savePosition({ page: next })} onCitation={cite} onAnnotation={changeAnnotation} onInitialized={reload} /> : isGoogleStudyKind(resource.kind) ? <StudyGoogleSource kind={resource.kind} url={sourceUrl ?? ''} originalUrl={resource.sourceUrl} title={resource.title} /> : <div className="h-full overflow-auto p-5"><h2 className="text-lg font-semibold">{resource.title}</h2><p className="my-4 text-sm text-muted">Open the source and keep your notes beside it.</p>{sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" className="text-sm text-accent underline">Open source ↗</a>}</div>}
      notebook={<PdfNotebook key={`${noteDocument.id}:${resource.id}`} resource={resource} topic={activeTopic} sourceUnit={unit} noteDocument={noteDocument} page={currentPage} resources={resources} blocks={blocks} cards={cards} tab={notebookTab} onTab={setNotebookTab} editor={editor} notes={notes} scrollRef={notesPane} navigate={navigate} options={notebookOptions} moment={videoMoment} getMoment={() => videoPlayerRef.current?.moment() ?? null} />}
    />{dialogs}</StudyDockProvider></StudyBlockPaneProvider></WorkspacePresentationProvider></SourceFocusProvider>;
  }
  return <div data-testid="study-workspace" inert={trashing} className="mx-auto max-w-[2200px] space-y-4 lg:flex lg:h-[calc(100dvh-8rem)] lg:min-h-0 lg:flex-col lg:gap-4 lg:space-y-0"><header className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">{activeTopic?.title ?? 'Study'}</h1><p className="mt-1 text-xs text-muted">{activeTopic?.description || 'Read, watch, and build your understanding.'}</p></div><div className="flex flex-wrap gap-2"><Link href="/study/trash" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted">Trash</Link><button type="button" aria-expanded={library} onClick={() => setLibrary(!library)} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted lg:hidden">{library ? 'Hide library' : 'Library'}</button>{unit && <button type="button" aria-expanded={context} onClick={() => setContext(!context)} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted">{context ? 'Hide context' : 'Context'}</button>}<button type="button" onClick={() => void openAddMaterial()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">+ Add material</button></div></header>{error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
  {resource && unit && <div className="space-y-3 lg:shrink-0"><header className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-panel-border bg-panel p-3"><div className="min-w-0"><h2 className="break-words text-sm font-semibold text-white">{resource.title}</h2><p className="mt-1 text-xs text-muted">{unit.title} · {units.filter((item) => item.completed).length}/{units.length} sections complete</p></div><div className="flex flex-wrap items-center gap-2">{!isOverview && <select aria-label="Move material to study topic" value={activeTopic?.id ?? ''} onChange={async (event) => { const topicId = event.target.value || null; if (await notes.current?.flush() === false || await pdf.current?.flush() === false || await companionRef.current?.flush() === false || await dockFlush.current?.flush() === false || !await flushPositions()) { setError('Save or resolve your topic notes before moving this material.'); return; } const result = await moveMaterialToTopic(resource.id, topicId); if (result.ok) reload(); else setError(result.error); }} className="max-w-44 rounded border border-panel-border bg-panel px-2 py-1.5 text-xs"><option value="">Unfiled</option>{resources.filter((item) => item.kind === 'topic').map((topic) => <option key={topic.id} value={topic.id}>{topic.title}</option>)}</select>}<select aria-label="Study pane view" disabled={isOverview} value={isOverview ? 'notes' : desktop ? view : mobileView} onChange={(event) => setView(event.target.value as typeof view)} className="rounded border border-panel-border bg-panel px-2 py-1.5 text-xs">{desktop && <option value="split">Source + Notes</option>}<option value="source">{resource.kind === 'pdf' ? 'Read pane' : 'Source pane'}</option><option value="notes">Notes pane</option></select>{isOverview && <button type="button" onClick={() => setEditingTopic(true)} className="rounded border border-panel-border px-2 py-1.5 text-xs text-muted">Topic settings</button>}{!isOverview && <button type="button" onClick={() => setEditUnit({ unit })} className="rounded border border-panel-border px-2 py-1.5 text-xs text-muted">Chapter / lesson settings</button>}<details className="relative"><summary aria-label="Material actions" className="cursor-pointer list-none px-2 text-muted">•••</summary><div className="absolute right-0 z-30 mt-2 w-44 space-y-1 rounded-lg border border-panel-border bg-panel p-2 shadow-xl">{(['title', 'delete'] as const).map((what) => <button type="button" key={what} onClick={() => void manageResource(what)} className={cn('block w-full rounded p-2 text-left text-xs hover:bg-white/5', what === 'delete' ? 'text-rose-300' : 'text-muted')}>{what === 'title' ? 'Rename' : 'Move to Trash'}</button>)}</div></details></div></header>
      <StudyMaterialNavigation resources={resources} resource={resource} targets={resumeTargets} navigate={navigate} />
      {!isOverview && <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted"><div className="flex items-center gap-3"><button type="button" onClick={async () => { const result = await saveStudyPosition(unit.id, { completed: !unit.completed }); if (result.ok) router.refresh(); else setError(result.error); }} className="text-accent">{unit.completed ? '✓ Completed · Mark unread' : 'Mark completed'}</button>{resource.kind === 'pdf' && <button type="button" onClick={() => void bookmark()} className="text-accent">Bookmark page</button>}</div><div className="flex gap-3"><button type="button" onClick={async () => { const result = await moveStudyUnit(unit.id, -1); if (result.ok) router.refresh(); else setError(result.error); }}>Move up</button><button type="button" onClick={async () => { const result = await moveStudyUnit(unit.id, 1); if (result.ok) router.refresh(); else setError(result.error); }}>Move down</button><button type="button" onClick={() => void moveToTrash(false)} className="text-rose-300">Move chapter / lesson to Trash</button></div></div>}</div>}
  <div className={cn('grid min-w-0 items-start gap-4 lg:min-h-0 lg:flex-1 lg:items-stretch lg:grid-cols-[220px_minmax(0,1fr)]', context && 'min-[112.5rem]:grid-cols-[220px_minmax(0,1fr)_300px]')}>
    <aside aria-label="Study contents" className={cn('min-w-0 space-y-3 rounded-xl border border-panel-border bg-panel p-3 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-hidden', !library && resource && 'max-lg:hidden')}><StudyContents resources={resources} topic={activeTopic} resource={resource} units={topicUnits.length ? topicUnits : units} currentUnitId={unit?.id} navigate={navigate} onError={setError} onAdd={() => void openAddMaterial()} onSection={() => setEditUnit({})} /></aside>
    {!resource || !unit ? <section className="flex min-h-[60dvh] flex-col items-center justify-center rounded-xl border border-dashed border-panel-border p-8 text-center"><h2 className="text-xl font-semibold text-white">Your study library</h2><p className="mt-3 max-w-md text-sm leading-relaxed text-muted">Upload a PDF book, add a YouTube video or playlist, or organize an external course. Keep chapter notes, drawings, and experiments beside the source.</p><button type="button" onClick={() => void openAddMaterial()} className="mt-5 rounded-lg bg-accent px-4 py-2 text-sm text-white">Add your first material</button></section> : <div className="min-w-0 lg:h-full lg:min-h-0">
      <div ref={split} className="grid min-w-0 gap-3 lg:h-full lg:min-h-0" style={{ gridTemplateColumns: !isOverview && desktop && view === 'split' ? `minmax(0,${width}fr) 8px minmax(0,${100 - width}fr)` : 'minmax(0,1fr)' }}>
        <section aria-label="Study source" className={cn('h-[calc(100dvh-270px)] min-h-[440px] min-w-0 overflow-hidden lg:h-full lg:min-h-0 rounded-xl border border-panel-border bg-panel', (isOverview || (desktop ? view === 'notes' : mobileView === 'notes')) && 'hidden')}>
          {resource.kind === 'pdf' ? <Pdf key={pdfEpoch} ref={pdf} resource={resource} unit={unit} annotations={annotations} initialPage={page} initialHighlight={highlight} onPosition={(next) => savePosition({ page: next })} onCitation={cite} onAnnotation={changeAnnotation} onInitialized={reload} /> : isGoogleStudyKind(resource.kind) ? <StudyGoogleSource key={`${unit.id}:${sourceUrl}`} kind={resource.kind} url={sourceUrl ?? ''} originalUrl={resource.sourceUrl} title={resource.title} /> : <div className="h-full min-h-0 space-y-4 overflow-y-auto p-4 overscroll-contain">{resource.kind === 'youtube' && sourceUrl ? <StudyVideo key={unit.id} unitId={unit.id} url={sourceUrl} autoPlay={seconds !== undefined} seconds={seconds ?? unit.lastSeconds} videoId={video ?? unit.lastVideoId ?? undefined} onPosition={(next, videoId) => savePosition({ seconds: next, videoId })} onCitation={(time, videoId) => { const href = `${studyHref(resource.id, unit.id, { seconds: time })}&video=${encodeURIComponent(videoId)}`; appendNote(newTextBlock(`[${resource.title.replace(/[\[\]\\]/g, '\\$&')} · ${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}](<${href}>)\n\n`)); showNotes(); }} /> : <><h3 className="text-lg font-semibold text-white">{unit.title}</h3><p className="text-sm leading-relaxed text-muted">Open the course at its provider and keep your lesson notes here.</p>{sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-accent px-4 py-2 text-sm text-white">Open course ↗</a>}<p className="text-xs leading-relaxed text-muted">Add modules and lesson URLs in the library. Each lesson has its own notes and progress.</p></>}</div>}
        </section>
        {!isOverview && desktop && view === 'split' && <div role="separator" tabIndex={0} aria-label="Resize source and notes" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(width)} onPointerDown={(event) => { dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (dragging.current && split.current) { const rect = split.current.getBoundingClientRect(); setWidth(Math.max(25, Math.min(75, (event.clientX - rect.left) / rect.width * 100))); } }} onPointerUp={(event) => { dragging.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { dragging.current = false; }} onKeyDown={(event) => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); setWidth(event.key === 'Home' ? 25 : event.key === 'End' ? 75 : Math.max(25, Math.min(75, width + (event.key === 'ArrowLeft' ? -2 : 2)))); }} className="cursor-col-resize rounded bg-panel-border/50 outline-none hover:bg-accent/40 focus:bg-accent/40" />}
        <section ref={notesPane} aria-label="Study block notes" className={cn('max-h-[calc(100dvh-270px)] min-h-[440px] min-w-0 overflow-y-auto lg:h-full lg:max-h-none lg:min-h-0 lg:overscroll-contain rounded-xl border border-panel-border bg-panel p-3', !isOverview && (desktop ? view === 'source' : mobileView === 'source') && 'hidden')}>{noteDocument && <><div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-panel-border pb-3"><p className="text-xs font-medium text-accent">{activeTopic && noteDocument.resourceId === activeTopic.id ? `Shared topic notes · ${activeTopic.title}` : activeTopic ? 'Earlier material notes' : 'Material notes'}</p>{activeTopic && resource.kind !== 'topic' && <button type="button" onClick={() => void navigate(`${studyHref(resource.id, unit.id)}${noteDocument.id === unit.id ? '' : '&notes=material'}`)} className="text-[11px] text-muted underline">{noteDocument.id === unit.id ? 'Back to shared topic notes' : 'Earlier material notes'}</button>}</div><StudyNotes key={noteDocument.id} ref={notes} unit={noteDocument} initialCards={cards} onBlocks={onBlocks} /></>}</section>
      </div>
    </div>}
    {unit && noteDocument && <StudyContext open={context} onClose={() => setContext(false)} unit={noteDocument} sourceUnitId={unit.id} blocks={blocks} annotations={annotations} onJump={(item) => { setView(desktop ? 'split' : 'source'); requestAnimationFrame(() => requestAnimationFrame(() => pdf.current?.jump(item.page, item))); }} onQuote={(item) => cite(item.text || item.comment || 'Bookmark', item.page, item.id, item.unitId)} onDelete={(item) => void removeAnnotation(item)} beforeContentsJump={showNotes} />}
  </div><AddMaterial key={activeTopic?.id ?? 'unfiled'} open={add} onClose={() => setAdd(false)} topics={topics} collections={resources.filter((item) => item.kind === 'topic')} topicId={activeTopic?.id} />{editUnit && resource && <StudyUnitDialog key={editUnit.unit?.id ?? 'new'} resource={resource} units={units} unit={editUnit.unit} onClose={() => setEditUnit(null)} onSaved={(id) => { setEditUnit(null); router.push(studyHref(resource.id, id)); reload(); }} />}{editingTopic && resource?.kind === 'topic' && <CreateStudyTopic topic={resource} onClose={() => setEditingTopic(false)} />}</div>;
}
