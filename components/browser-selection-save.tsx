'use client';
import { hasPendingRichTextUploads } from '@/lib/pending-rich-text-uploads';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { prepareBrowserSelection, saveBrowserSelection } from '@/app/browser-selection-actions';
import { browserSelectionSourceSchema, selectionProblemSlug, BROWSER_NOTE_SAVED, type BrowserSelectionSource } from '@/lib/browser-selection';
import { RecallDeckFields, tagsFromText } from './recall/decks';
import { notifyKnowledgeChanged } from './knowledge-context';
import { recallChanged } from './recall/events';
type Request = { id: string; source: BrowserSelectionSource; slug: string | null };
type Problem = { id: number; slug: string; title: string };
const RichText = dynamic(() => import('./journal-rich-text').then(module=>module.JournalRichText), {ssr:false});
const field = 'mt-1 w-full rounded-lg border border-panel-border bg-background p-2.5 text-sm text-slate-200 outline-none focus:border-accent';
export function BrowserSelectionSave() {
  const [request, setRequest] = useState<Request | null>(null), active = useRef(false);
  useEffect(() => {
    const root = document.documentElement;
    const receive = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      const source = browserSelectionSourceSchema.safeParse(detail?.source);
      if (!source.success || typeof detail?.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(detail.id)) { root.dataset.saveSelectionError = 'This selection is invalid or too large.'; return; }
      if (active.current || document.querySelector('dialog[open]')) { root.dataset.saveSelectionError = 'Close the current dialog before saving another selection.'; return; }
      active.current = true; root.dataset.saveSelectionReceipt = detail.id; delete root.dataset.saveSelectionError;
      setRequest({ id: detail.id, source: source.data, slug: selectionProblemSlug(location.pathname) });
    };
    root.dataset.saveSelectionReady = 'true'; document.addEventListener('leetanki:save-selection', receive);
    return () => { delete root.dataset.saveSelectionReady; document.removeEventListener('leetanki:save-selection', receive); };
  }, []);
  return request ? <SelectionDialog key={request.id} request={request} close={() => { active.current = false; setRequest(null); }} /> : null;
}
function SelectionDialog({ request, close }: { request: Request; close: () => void }) {
  const router = useRouter(), dialog = useRef<HTMLDialogElement>(null);
  const [problems, setProblems] = useState<Problem[] | null>(null), [problemId, setProblemId] = useState(''), [mode, setMode] = useState<'note'|'card'|'both'>('both');
  const [prepared, setPrepared] = useState(false);
  const [note, setNote] = useState(request.source.text), [question, setQuestion] = useState(''), [answer, setAnswer] = useState(request.source.text);
  const [deck, setDeck] = useState('General'), [tags, setTags] = useState(''), [error, setError] = useState(''), [saved, setSaved] = useState<{ problemHref: string | null; cardId: string | null } | null>(null), [pending, start] = useTransition();
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  const load = () => { setError(''); void prepareBrowserSelection(request.source).then(result => { if (!result.ok) { setError(result.error); return; } setProblems(result.problems); setNote(result.markdown); setAnswer(result.markdown); setPrepared(true); const current = result.problems.find(problem => problem.slug === request.slug); if (current) setProblemId(String(current.id)); }).catch(() => setError('Could not load problems. Try again.')); };
  useEffect(() => { let live = true; void prepareBrowserSelection(request.source).then(result => { if (!live) return; if (!result.ok) { setError(result.error); return; } setProblems(result.problems); setNote(result.markdown); setAnswer(result.markdown); setPrepared(true); const current = result.problems.find(problem => problem.slug === request.slug); if (current) setProblemId(String(current.id)); }).catch(() => { if (live) setError('Could not load problems. Try again.'); }); return () => { live = false; }; }, [request.slug, request.source]);
  const wantsNote = mode !== 'card', wantsCard = mode !== 'note';
  return <dialog ref={dialog} aria-labelledby="browser-selection-title" onCancel={event => { event.preventDefault(); if (!pending) close(); }} onKeyDown={event => event.stopPropagation()} className="m-auto max-h-[90dvh] w-[min(94vw,720px)] overflow-y-auto rounded-xl border border-panel-border bg-panel p-5 text-slate-200 shadow-2xl backdrop:bg-black/65">
    <header className="mb-4 flex items-center justify-between gap-3"><h2 id="browser-selection-title" className="text-lg font-semibold">{saved ? 'Selection saved' : 'Save browser selection'}</h2><button type="button" aria-label="Close save selection" disabled={pending} onClick={close} className="px-2 text-xl text-muted">×</button></header>
    {saved ? <div className="space-y-4"><p role="status" className="text-sm text-emerald-300">{mode === 'both' ? 'The problem note and recall card are saved.' : mode === 'note' ? 'The selection is in the problem notes.' : 'Your recall card is saved.'}</p><div className="flex flex-wrap gap-3">{saved.problemHref && <Link href={`${saved.problemHref}#problem-notes`} onClick={close} className="text-sm text-accent underline">Open problem notes</Link>}{saved.cardId && <Link href={`/cards?view=browse&card=${saved.cardId}`} onClick={close} className="text-sm text-accent underline">Open recall card</Link>}<button type="button" onClick={close} className="rounded-lg border border-panel-border px-3 py-2 text-sm">Done</button></div></div> : <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (hasPendingRichTextUploads()) { setError('Wait for image uploads to finish before saving.'); return; } start(async () => { setError(''); try { const result = await saveBrowserSelection({ id: request.id, source: request.source, format: 'markdown', problemId: problemId ? Number(problemId) : null, mode, note: wantsNote ? note : '', question: wantsCard ? question : '', answer: wantsCard ? answer : '', deck: wantsCard ? deck : 'General', tags: wantsCard ? tagsFromText(tags) : [] }); if (!result.ok) { setError(result.error); return; } if (result.appended) document.dispatchEvent(new CustomEvent(BROWSER_NOTE_SAVED, { detail: { problemId: result.problemId, appended: result.appended, format: result.format } })); if (result.appended) notifyKnowledgeChanged(); if (result.cardId) recallChanged(); setSaved(result); router.refresh(); } catch { setError('Could not save. Your draft is kept here; try again.'); } }); }}>
      <p className="break-all text-xs text-muted">From <a href={request.source.url} target="_blank" rel="noreferrer" className="text-accent underline">{request.source.title}</a></p>
      <fieldset disabled={pending || !problems || !prepared} className="space-y-4 disabled:opacity-60"><legend className="sr-only">Selection destination and content</legend>
        <div className="flex flex-wrap gap-2" aria-label="Save selection as">{(['note','card','both'] as const).map(value => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`rounded-lg border px-3 py-2 text-sm ${mode === value ? 'border-accent bg-accent/15 text-accent' : 'border-panel-border text-muted'}`}>{value === 'note' ? 'Note' : value === 'card' ? 'Recall card' : 'Both'}</button>)}</div>
        <label className="block text-xs text-muted">Problem {wantsNote ? '' : '(optional)'}<select aria-label="Problem for browser selection" className={field} required={wantsNote} value={problemId} onChange={event => setProblemId(event.target.value)}><option value="">{problems ? 'Choose a problem…' : 'Loading problems…'}</option>{problems?.map(problem => <option key={problem.id} value={problem.id}>{problem.title}</option>)}</select></label>
        {wantsNote && <section data-selection-note aria-label="Selected problem note"><p className="mb-1 text-xs text-muted">Problem note</p>{prepared ? <RichText key="note" label="Browser selection note" value={note} onChange={setNote} initialMode="preview" recallTools /> : <p className="text-sm text-muted">Preparing formatted selection…</p>}<p className="mt-1 text-xs text-muted">Appends to Notes. Existing notes, key insight, and common mistake are kept.</p></section>}
        {wantsCard && <div className="space-y-3 rounded-lg border border-panel-border p-3"><p className="text-xs text-muted">Write one focused question and shorten the answer if needed. The problem and browser-source links are added automatically.</p><label className="block text-xs text-muted">Question<textarea aria-label="Browser recall question" required rows={2} maxLength={4000} className={field} value={question} onChange={event => setQuestion(event.target.value)} placeholder="What should you be able to recall?" /></label><section data-selection-answer aria-label="Selected recall answer"><p className="mb-1 text-xs text-muted">Answer</p>{prepared ? <RichText key="answer" label="Browser recall answer" value={answer} onChange={setAnswer} initialMode="preview" recallTools /> : <p className="text-sm text-muted">Preparing formatted selection…</p>}<p className="mt-1 text-xs text-muted">{answer.length.toLocaleString()} characters · 16,000 total including source links</p></section><RecallDeckFields deck={deck} tags={tags} onDeck={setDeck} onTags={setTags} /></div>}
      </fieldset>
      {error && <p role="alert" className="text-sm text-rose-300">{error}{!problems && <button type="button" onClick={load} className="ml-2 underline">Retry loading problems</button>}</p>}
      <div className="flex gap-3"><button type="submit" disabled={pending || !problems || !prepared} className="rounded-lg bg-accent-strong px-4 py-2 text-sm font-medium text-white disabled:opacity-40">{pending ? 'Saving…' : mode === 'both' ? 'Save note + card' : mode === 'note' ? 'Save note' : 'Save recall card'}</button><button type="button" disabled={pending} onClick={close} className="rounded-lg border border-panel-border px-3 py-2 text-sm">Cancel</button></div>
    </form>}
  </dialog>;
}
