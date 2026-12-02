'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BlockBody } from '../journal-reader';
import { RecallLibrary } from '../recall/library';
import { RECALL_EVENT } from '../recall/events';
import { StudyKindIcon } from './study-kind-icon';
import { studyRecallCount } from '@/app/study/actions';
import { blockLabel, quickStudyNote, quickVideoNote, videoTime, studyNoteSources, type StudyVideoMoment, type StudyNoteSource } from '@/lib/study-notebook';
import { newTextBlock, type JournalBlock } from '@/lib/journal';
import type { StudyResource, StudyUnit } from '@/lib/study';
import type { StudyNotesHandle } from './study-notes';
import type { ProblemCard } from '@/lib/queries';
import s from './pdf-workspace.module.css';
export type NotebookTab = 'notes' | 'cards' | 'blocks';
export function PdfNotebook({ resource, topic, noteDocument, sourceUnit, page, resources, blocks, cards, tab, onTab, editor, notes, scrollRef, navigate, options, moment, getMoment }: {
  resource: StudyResource; topic?: StudyResource; noteDocument: StudyUnit; sourceUnit: StudyUnit; page: number; resources: StudyResource[]; blocks: JournalBlock[]; cards: ProblemCard[];
  tab: NotebookTab; onTab: (tab: NotebookTab) => void; editor: ReactNode; notes: React.RefObject<StudyNotesHandle | null>; scrollRef: (node: HTMLElement | null) => void; navigate: (href: string) => Promise<void>; options: ReactNode; moment?: StudyVideoMoment; getMoment?: () => StudyVideoMoment | null;
}) {
  const [filter, setFilter] = useState('all'), [count, setCount] = useState<number | null>(null), [draft, setDraft] = useState(''), [attach, setAttach] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [queued, setQueued] = useState<string | null>(null);
  const list = useRef<HTMLElement>(null);
  const setList = useCallback((node: HTMLElement | null) => { list.current = node; scrollRef(node); }, [scrollRef]);
  const draftKey = `study-quick-note:${noteDocument.id}:${resource.id}`;
  const [draftReady, setDraftReady] = useState(false);
  const draftLoadedRef = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (draftLoadedRef.current) return;
      draftLoadedRef.current = true;
      try { const saved = localStorage.getItem(draftKey); if (saved) setDraft(saved); } catch {}
      setDraftReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [draftKey]);
  const changeDraft = (value: string) => { setDraft(value); try { if (value) localStorage.setItem(draftKey, value); else localStorage.removeItem(draftKey); } catch {} };
  useEffect(() => { let live = true; const load = () => { void studyRecallCount(noteDocument.resourceId).then(value => { if (live) setCount(value); }).catch(() => {}); }; load(); window.addEventListener(RECALL_EVENT, load); return () => { live = false; window.removeEventListener(RECALL_EVENT, load); }; }, [noteDocument.resourceId]);
  const textNotes = useMemo(() => blocks.filter(block => block.type === 'text').map(block => ({ block, sources: studyNoteSources(block.text, resources) })).reverse(), [blocks, resources]);
  const visible = textNotes.filter(note => filter === 'all' || note.sources.some(source => source.resourceId === filter));
  const current = visible.filter(note => note.sources.some(source => source.resourceId === resource.id && (resource.kind === 'youtube' ? source.seconds !== undefined && !!moment && (!source.videoId || source.videoId === moment.videoId) && source.seconds <= moment.seconds && moment.seconds - source.seconds < 10 : source.page === page)));
  const earlier = visible.filter(note => !current.includes(note));
  const cardMap = Object.fromEntries(cards.map(card => [card.id, card]));
  const openBlock = (id?: string) => {
    onTab('blocks');
    if (id) requestAnimationFrame(() => requestAnimationFrame(() => {
      const node = list.current?.querySelector<HTMLElement>(`[data-journal-block-id="${CSS.escape(id)}"]`);
      node?.scrollIntoView({ block: 'nearest' }); node?.querySelector<HTMLButtonElement>('button[aria-label^="Edit block"]')?.click();
    }));
  };
  const save = async () => {
    if (!draft.trim() || busy) return; setBusy(true); setError('');
    try {
      if (!queued) {
        const exact = resource.kind === 'youtube' ? getMoment?.() : null;
        if (attach && resource.kind === 'youtube' && !exact) { setError('Wait for the video to load before attaching a timestamp, or choose a general topic note.'); return; }
        const block = newTextBlock(resource.kind === 'youtube' && exact ? quickVideoNote(draft, resource, sourceUnit.id, exact, attach) : quickStudyNote(draft, resource, sourceUnit.id, page, attach && resource.kind === 'pdf'));
        if (!notes.current?.append(block)) { setError('Open Blocks to resolve the browser draft or save conflict before adding this note.'); return; }
        setQueued(block.id);
        try { localStorage.removeItem(draftKey); } catch {}
      }
      if (!await notes.current?.flush()) { setError('The note is kept in the notebook. Retry saving, or open Blocks to resolve the save error.'); return; }
      setQueued(null); setDraft('');
    } catch { setError('Could not save. Your text is retained; try again.'); }
    finally { setBusy(false); }
  };
  const sourceLabel = (source: StudyNoteSource) => `${source.label}${source.page ? ` · p.${source.page}` : source.seconds !== undefined ? ` · ${videoTime(source.seconds)}` : ''}`;
  const renderNote = (note: typeof textNotes[number], here: boolean) => {
    const source = note.sources.find(item => item.resourceId === resource.id) ?? note.sources[0];
    return <article key={note.block.id} data-pdf-note={note.block.id} className={`${s.note} ${here ? s.here : ''}`}>
      {source && <button type="button" className={s.jump} title={sourceLabel(source)} onClick={() => void navigate(source.href)}><StudyKindIcon kind={resources.find(item => item.id === source.resourceId)?.kind ?? 'pdf'} /><span>{sourceLabel(source)}</span></button>}
      <div className={s.noteBody}><BlockBody block={note.block} cards={cardMap} /></div>
      <button type="button" className={s.editNote} onClick={() => openBlock(note.block.id)}>Edit in Blocks →</button>
    </article>;
  };
  return <>
    <div className={s.notebookHeader}><div><h2>{topic && noteDocument.resourceId === topic.id ? 'Topic notebook' : topic ? 'Earlier material notes' : 'Material notebook'}</h2><p>{topic && noteDocument.resourceId === topic.id ? 'Shared by all materials in this topic' : resource.title}</p></div>{options}</div>
    <div className={s.tabs} role="tablist" aria-label="Notebook sections">{(['notes', 'cards', 'blocks'] as const).map((value, index, tabs) => <button key={value} type="button" role="tab" id={`pdf-notebook-${value}-tab`} aria-controls={`pdf-notebook-${value}-panel`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} className={s.tab} onClick={() => onTab(value)} onKeyDown={event => {
      const next = event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length] : event.key === 'ArrowLeft' ? tabs[(index + 2) % tabs.length] : event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[2] : null;
      if (!next) return; event.preventDefault(); onTab(next); document.getElementById(`pdf-notebook-${next}-tab`)?.focus();
    }}>{value[0].toUpperCase() + value.slice(1)}<b>{value === 'notes' ? textNotes.length : value === 'blocks' ? blocks.length : count ?? ''}</b></button>)}</div>
    <section ref={setList} className={s.notebookBody} aria-label="Notebook content">
      <div id="pdf-notebook-notes-panel" role="tabpanel" aria-labelledby="pdf-notebook-notes-tab" hidden={tab !== 'notes'}>
        <div className={s.chips}><button className={s.chip} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All {textNotes.length}</button>{resources.filter(item => textNotes.some(note => note.sources.some(source => source.resourceId === item.id))).map(item => <button type="button" key={item.id} title={item.title} className={s.chip} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}><StudyKindIcon kind={item.kind} /><span>{item.title}</span><b>{textNotes.filter(note => note.sources.some(source => source.resourceId === item.id)).length}</b></button>)}</div>
        {current.length > 0 && <><h3 className={s.groupTitle}>{resource.kind === 'youtube' ? 'At this moment' : 'On this page'} · {current.length}</h3>{current.map(note => renderNote(note, true))}</>}
        {resource.kind === 'youtube' ? <>{[
          { label: 'Earlier in this video', notes: earlier.filter(note => note.sources.some(source => source.resourceId === resource.id)) },
          ...resources.filter(item => item.id !== resource.id).map(item => ({ label: `From ${item.title}`, notes: earlier.filter(note => !note.sources.some(source => source.resourceId === resource.id) && note.sources[0]?.resourceId === item.id) })),
          { label: 'General notes', notes: earlier.filter(note => !note.sources.length) },
        ].filter(group => group.notes.length).map(group => <div key={group.label}><h3 className={s.groupTitle}>{group.label} · {group.notes.length}</h3>{group.notes.map(note => renderNote(note, false))}</div>)}</> : earlier.length > 0 && <><h3 className={s.groupTitle}>{current.length ? 'Earlier' : 'Notes'} · {earlier.length}</h3>{earlier.map(note => renderNote(note, false))}</>}
        {!visible.length && <p className={s.muted}>Write a page-linked note below, select PDF text to send it here, or open Blocks to add drawings, code and images.</p>}
      </div>
      <div id="pdf-notebook-cards-panel" role="tabpanel" aria-labelledby="pdf-notebook-cards-tab" hidden={tab !== 'cards'}>{tab === 'cards' && <RecallLibrary studyResourceId={noteDocument.resourceId} defaultOpen />}</div>
      <div id="pdf-notebook-blocks-panel" role="tabpanel" aria-labelledby="pdf-notebook-blocks-tab" hidden={tab !== 'blocks'}><details className="mb-3 text-xs text-muted"><summary className="cursor-pointer">Jump to a block</summary><div className="mt-2 space-y-1">{blocks.map((block, index) => <button key={block.id} className="block w-full truncate py-1 text-left text-accent" onClick={() => openBlock(block.id)}>{index + 1}. {blockLabel(block)}</button>)}</div></details>{editor}</div>
    </section>
    {tab === 'notes' && <div className={s.composer}>
      <div className={s.composerMeta}><button type="button" className={s.chip} aria-pressed={attach} onClick={() => setAttach(before => !before)} disabled={busy || Boolean(queued)}><StudyKindIcon kind={resource.kind} /><span>{attach ? resource.kind === 'youtube' ? `Attach to ${moment ? videoTime(moment.seconds) : 'video timestamp'}` : `Attach to p.${page}` : 'General topic note'}</span></button><span>{resource.kind === 'youtube' ? 'Follows where you watch' : 'Follows where you read'}</span></div>
      <div className={s.composerBox}><textarea aria-label={resource.kind === 'youtube' ? 'Write a note at this moment' : 'Write a note about this page'} placeholder={resource.kind === 'youtube' ? 'Write a note at this moment' : 'Write a note about this page'} rows={2} value={draft} disabled={!draftReady || busy || Boolean(queued)} onChange={event => changeDraft(event.target.value)} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void save(); } }} /><button type="button" disabled={!draft.trim() || busy} className={`${s.button} ${s.primary}`} onClick={() => void save()}>{busy ? 'Saving…' : queued ? 'Retry' : 'Save'}</button></div>
      {error && <div role="alert" className="mt-2 text-xs text-rose-300">{error}<button className="ml-2 underline" onClick={() => openBlock()}>Open Blocks</button></div>}
    </div>}
  </>;
}
