'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { findMistakeNotes, loadMistakes, mistakeAttemptProblem, removeMistake, resolveMistake, saveMistake } from '@/app/mistakes/actions';
import { searchProblemsForLink } from '@/app/actions';
import { MISTAKE_CATEGORIES, type Mistake, type MistakeInput } from '@/lib/mistakes';
const field = 'w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm outline-none focus:border-accent';
const button = 'cursor-pointer rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-slate-300 hover:border-accent hover:text-accent disabled:opacity-40';
const eventName = 'leetanki:mistakes';
const changed = () => window.dispatchEvent(new Event(eventName));
export function MistakeCapture({ problemId, attemptId = null, suggestion, label = 'Capture a mistake' }: {
  problemId?: number; attemptId?: number | null; label?: string;
  suggestion?: Pick<MistakeInput, 'category' | 'description' | 'followUp'>;
}) {
  const [open, setOpen] = useState(false), [context, setContext] = useState(problemId);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState(''), [pending, start] = useTransition();
  return <div className={open ? "min-w-0 w-full basis-full" : "min-w-0"} onKeyDown={(event) => event.stopPropagation()}>
    {accepted && suggestion ? <span role="status" className="text-xs text-emerald-400">Saved to mistakes</span> : !open ? <button type="button" disabled={pending} className={button} onClick={() => start(async () => {
      setError('');
      try { setContext(problemId ?? await mistakeAttemptProblem(attemptId!)); setOpen(true); }
      catch { setError('Could not open this attempt. Try again.'); }
    })}>{pending ? 'Opening…' : label}</button> : context && <MistakeForm key={`${attemptId}:${context}`} problemId={context} attemptId={attemptId} suggestion={suggestion} onCancel={() => setOpen(false)} onSaved={() => { changed(); setOpen(false); setAccepted(Boolean(suggestion)); }} />}
    {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
  </div>;
}
function MistakeForm({ problemId, attemptId, existing, suggestion, onCancel, onSaved }: {
  problemId: number; attemptId: number | null; existing?: Mistake;
  suggestion?: Pick<MistakeInput, 'category' | 'description' | 'followUp'>;
  onCancel: () => void; onSaved: () => void;
}) {
  const [value, setValue] = useState<MistakeInput>(() => existing ?? { id: crypto.randomUUID(), problemId, attemptId, category: 'implementation', description: '', followUp: '', noteId: null, practiceProblemId: null, source: suggestion ? 'ai' : 'manual', ...suggestion });
  const [noteQuery, setNoteQuery] = useState(''), [problemQuery, setProblemQuery] = useState('');
  const [notes, setNotes] = useState<{ id: string; title: string }[]>([]), [problems, setProblems] = useState<{ id: number; title: string }[]>([]);
  const [noteTitle, setNoteTitle] = useState(existing?.noteTitle ?? ''), [problemTitle, setProblemTitle] = useState(existing?.practiceTitle ?? '');
  const [error, setError] = useState(''), [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => { if (noteQuery.trim().length >= 2) void findMistakeNotes(noteQuery).then((rows) => { if (live) setNotes(rows); }).catch(() => { if (live) setError('Could not search notes. Try again.'); }); }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [noteQuery]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => { if (problemQuery.trim().length >= 2) void searchProblemsForLink(problemQuery).then((rows) => { if (live) setProblems(rows); }).catch(() => { if (live) setError('Could not search problems. Try again.'); }); }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [problemQuery]);
  return <form aria-label="Mistake and follow-up" className="my-3 min-w-0 space-y-3 rounded-xl border border-accent/30 bg-panel p-4" onSubmit={(event) => {
    event.preventDefault(); start(async () => { setError(''); try { const result = await saveMistake(value); if (result.ok) onSaved(); else setError(result.error); } catch { setError('Could not save. Your text is still here; try again.'); } });
  }}>
    <p className="text-sm font-semibold text-white">{existing ? 'Edit learning point' : suggestion ? 'Review this AI suggestion before saving' : 'What should you practice next?'}</p>
    <label className="block space-y-1 text-xs text-muted">Category<select className={field} value={value.category} onChange={(e) => setValue({ ...value, category: e.target.value as MistakeInput['category'] })}>{Object.entries(MISTAKE_CATEGORIES).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
    <label className="block space-y-1 text-xs text-muted">Mistake<textarea required maxLength={2000} rows={2} className={field} value={value.description} onChange={(e) => setValue({ ...value, description: e.target.value })} placeholder="I forgot to handle an empty input…" /></label>
    <label className="block space-y-1 text-xs text-muted">Follow-up practice<textarea required maxLength={2000} rows={2} className={field} value={value.followUp} onChange={(e) => setValue({ ...value, followUp: e.target.value })} placeholder="Before coding, list the empty, single-item, and duplicate cases." /></label>
    <details className="space-y-2 text-xs text-muted"><summary className="cursor-pointer">Link a note or another practice problem (optional)</summary>
      <label className="block pt-2">Find a note<input aria-label="Find linked note" type="search" maxLength={200} className={`${field} mt-1`} value={noteQuery} onChange={(e) => { setNoteQuery(e.target.value); setNotes([]); }} /></label>
      {notes.map((note) => <button key={note.id} type="button" className={`${button} mr-1 mb-1`} onClick={() => { setValue({ ...value, noteId: note.id }); setNoteTitle(note.title); setNoteQuery(''); setNotes([]); }}>{note.title || 'Untitled'}</button>)}
      {value.noteId && <p>Linked note: {noteTitle || 'Note unavailable'} <button type="button" className="text-accent" onClick={() => setValue({ ...value, noteId: null })}>Remove link</button></p>}
      <label className="block pt-2">Find a practice problem<input aria-label="Find practice problem" type="search" maxLength={200} className={`${field} mt-1`} value={problemQuery} onChange={(e) => { setProblemQuery(e.target.value); setProblems([]); }} /></label>
      {problems.map((problem) => <button key={problem.id} type="button" className={`${button} mr-1 mb-1`} onClick={() => { setValue({ ...value, practiceProblemId: problem.id }); setProblemTitle(problem.title); setProblemQuery(''); setProblems([]); }}>{problem.title}</button>)}
      {value.practiceProblemId && <p>Practice: {problemTitle} <button type="button" className="text-accent" onClick={() => setValue({ ...value, practiceProblemId: null })}>Remove link</button></p>}
    </details>
    {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
    <div className="flex gap-2"><button disabled={pending} className={`${button} bg-accent/15 text-accent`} type="submit">{pending ? 'Saving…' : 'Save learning point'}</button><button disabled={pending} className={button} type="button" onClick={onCancel}>Cancel</button></div>
  </form>;
}
export function MistakePanel({ problemId, attemptId, review = false, initial, initialShowResolved = false, focusId }: { problemId?: number; attemptId?: number; review?: boolean; initial?: Mistake[]; initialShowResolved?: boolean; focusId?: string }) {
  const [rows, setRows] = useState<Mistake[]>(initial ?? []), [loaded, setLoaded] = useState(Boolean(initial));
  const [error, setError] = useState(''), [showResolved, setShowResolved] = useState(initialShowResolved), [editId, setEditId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sequence = useRef(0);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      const request = ++sequence.current;
      void loadMistakes({ problemId, attemptId, mistakeId: focusId }).then((items) => { if (alive && request === sequence.current) { setRows(items); setLoaded(true); setError(''); } }).catch(() => { if (alive && request === sequence.current) { setLoaded(true); setError('Could not load learning points.'); } });
    };
    refresh(); window.addEventListener(eventName, refresh);
    return () => { alive = false; window.removeEventListener(eventName, refresh); };
  }, [problemId, attemptId, focusId]);
  const open = rows.filter((row) => !row.resolvedAt);
  const visible = showResolved ? rows : open;
  const update = (task: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setError(''); try { const result = await task(); if (result.ok) changed(); else setError(result.error ?? 'Could not update.'); } catch { setError('Could not update. Try again.'); } });
  return <section aria-label="Mistakes and follow-up practice" className="min-w-0 space-y-3" onKeyDown={(event) => { if ((event.target as Element).closest('input,textarea,select,form')) event.stopPropagation(); }}>
    {focusId && rows[0] && <p className="text-xs text-accent">Showing selected mistake · <Link href={`/problems/${rows[0].problemSlug}`} className="underline">Show all mistakes for this problem</Link></p>}
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-white">{review ? 'Mistakes to revisit' : 'Mistakes & follow-up'} <span className="text-xs font-normal text-muted">{open.length} open</span></h3>
      <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={showResolved} onChange={(event) => setShowResolved(event.target.checked)} />Show resolved</label></div>
    {error && <p role="alert" className="text-xs text-rose-300">{error} <button className="text-accent underline" onClick={changed}>Retry</button></p>}
    {!loaded ? <p className="text-xs text-muted">Loading learning points…</p> : !visible.length && <p className="text-xs text-muted">No {showResolved ? '' : 'open '}learning points. Capture one after an attempt or from AI feedback.</p>}
    {visible.map((row) => <article key={row.id} data-search-mistake={row.id} className="min-w-0 space-y-2 rounded-lg border border-panel-border p-3">
      {editId === row.id ? <MistakeForm existing={row} problemId={row.problemId} attemptId={row.attemptId} onCancel={() => setEditId(null)} onSaved={() => { setEditId(null); changed(); }} /> : <>
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted"><span className="text-accent">{MISTAKE_CATEGORIES[row.category]}</span><Link href={`/problems/${row.problemSlug}`} className="hover:text-accent">{row.problemTitle}</Link>{row.attemptId && <span>Attempt #{row.attemptId}</span>}{row.source === 'ai' && <span>Accepted AI suggestion</span>}{row.resolvedAt && <span className="text-emerald-400">Resolved</span>}</div>
        <p className="whitespace-pre-wrap break-words text-sm text-slate-200">{row.description}</p>
        {review ? <><p className="whitespace-pre-wrap break-words text-sm text-accent">Practice: {row.followUp}</p><details className="text-xs text-muted"><summary className="cursor-pointer">Reflect before marking resolved</summary><p className="mt-2">Can you explain the correction and apply it without a hint?</p></details></> : <p className="whitespace-pre-wrap break-words text-xs text-muted">Next: {row.followUp}</p>}
        <div className="flex flex-wrap gap-2">
          <Link className={button} href={`/problems/${row.practiceSlug ?? row.problemSlug}/${(row.practiceTrack ?? row.track) === 'design' ? 'design' : 'solve'}`}>Practice{row.practiceTitle ? `: ${row.practiceTitle}` : ''} →</Link>
          {row.noteId && row.noteTitle && <Link className={button} href={`/notes/${row.noteId}`}>Note: {row.noteTitle}</Link>}
          <button className={button} disabled={pending} onClick={() => update(() => resolveMistake(row.id, !row.resolvedAt))}>{row.resolvedAt ? 'Reopen' : 'Mark resolved'}</button>
          <button className={button} disabled={pending} onClick={() => setEditId(row.id)}>Edit</button>
          <button className={`${button} text-rose-300`} disabled={pending} onClick={() => { if (window.confirm('Remove this learning point?')) update(() => removeMistake(row.id)); }}>Remove</button>
        </div>
      </>}
    </article>)}
    {rows.length === 500 && <p className="text-xs text-muted">Showing the latest 500 learning points. Open a problem to narrow the list.</p>}
    {problemId && <MistakeCapture problemId={problemId} attemptId={attemptId ?? null} />}
  </section>;
}

export function MistakeReviewQueue() {
  const [opened, setOpened] = useState(false);
  return <details className="rounded-xl border border-accent/30 bg-panel p-4" onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className="cursor-pointer text-sm font-semibold text-accent">Mistakes &amp; follow-up practice</summary>
    {opened && <div className="mt-4"><MistakePanel review /></div>}
  </details>;
}
