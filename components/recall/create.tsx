'use client';
import { hasPendingRichTextUploads } from '@/lib/pending-rich-text-uploads';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useSearchParams } from 'next/navigation';
import { createPortal } from 'react-dom';
import { RecallDeckFields, tagsFromText } from './decks';
import { createRecallCard } from '@/app/recall/actions';
import type { RecallSourceInput } from '@/lib/recall';
import dynamic from 'next/dynamic';
import { clozeNumbers, plainToMarkdown, recallSides, type RecallMode } from '@/lib/recall-presentation';
const RecallContent = dynamic(() => import('./content').then((m) => m.RecallContent));
const JournalRichText = dynamic(() => import('../journal-rich-text').then((m) => m.JournalRichText));
import { recallSourcePosition } from '@/lib/recall-source-label';
import { recallChanged } from './events';
const field = 'w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm outline-none focus:border-accent';
export function RecallCreateButton({ source, initialAnswer = '', label = 'Create recall question', beforeCreate, prepareSource, disabled = false }: {
  source: RecallSourceInput; initialAnswer?: string; label?: string; beforeCreate?: () => Promise<boolean>; prepareSource?: () => RecallSourceInput; disabled?: boolean;
}) {
  const [capturedSource, setCapturedSource] = useState(source);
  const [open, setOpen] = useState(false), [pending, start] = useTransition(), [error, setError] = useState('');
  return <span data-recall-ui className="inline-block max-w-full" onKeyDown={(e) => e.stopPropagation()}>
    <button type="button" disabled={disabled || pending} onMouseDown={(e) => e.preventDefault()} onClick={() => start(async () => {
      setError(''); try { const snapshot = prepareSource ? prepareSource() : source; if (beforeCreate && !await beforeCreate()) { setError('Save or recover the source document first.'); return; } setCapturedSource(snapshot); setOpen(true); }
      catch (error) { setError(error instanceof Error ? error.message : 'Could not prepare the source. Try again.'); }
    })} className="cursor-pointer rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-xs text-accent hover:bg-accent/20 disabled:opacity-40">{pending ? 'Preparing…' : label}</button>
    {error && <span role="alert" className="ml-2 text-xs text-rose-300">{error}</span>}
    {open && createPortal(<RecallCreateDialog source={capturedSource} initialAnswer={initialAnswer} onClose={() => setOpen(false)} />, document.body)}
  </span>;
}
function RecallCreateDialog({ source, initialAnswer, onClose }: { source: RecallSourceInput; initialAnswer: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), id = useRef(crypto.randomUUID());
  const [mode, setMode] = useState<RecallMode>('basic');
  const [deck, setDeck] = useState('General'), [tags, setTags] = useState('');
  const [question, setQuestion] = useState(''), [answer, setAnswer] = useState(plainToMarkdown(initialAnswer.slice(0, 16000)));
  const [error, setError] = useState(''), [pending, start] = useTransition();
  useEffect(() => {
    const node = dialog.current!, previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    node.showModal(); document.body.style.overflow = 'hidden';
    return () => { node.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return <dialog data-recall-ui ref={dialog} aria-label="Create recall question" onCancel={(e) => { e.preventDefault(); if (!pending) onClose(); }} onClick={(e) => { if (e.target === e.currentTarget && !pending) onClose(); }} className="fixed inset-0 m-auto max-h-[90dvh] w-[min(850px,94vw)] max-w-none overflow-auto rounded-xl border border-panel-border bg-panel p-5 text-slate-200 shadow-xl backdrop:bg-black/70">
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (hasPendingRichTextUploads()) { setError('Wait for image uploads to finish before saving.'); return; } start(async () => { setError(''); try { const result = await createRecallCard({ id: id.current, question, answer, source, deck, tags: tagsFromText(tags), mode, presentation: { format: 'markdown', cloze: null } }); if (!result.ok) setError(result.error); else { recallChanged(); onClose(); } } catch { setError('Could not save. Your text is retained; try again.'); } }); }}>
      <h2 className="text-lg font-semibold text-white">Create recall question</h2><p className="text-xs text-muted">Write a focused question you can answer from memory. The answer starts hidden during review.</p>
      {recallSourcePosition(source) && <div className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-slate-200"><p className="font-medium text-accent">{recallSourcePosition(source)}</p><p className="mt-1 text-muted">{source.seconds !== undefined && source.seconds !== null ? 'This exact video moment is attached to the card. During review, use Watch from to return here. Write your own question and answer below.' : 'This PDF page is attached to the card.'}</p></div>}
      <RecallDeckFields deck={deck} tags={tags} onDeck={setDeck} onTags={setTags} source={source} suggest />
      <label className="block text-xs text-muted">Card type <select aria-label="Card type" value={mode} disabled={pending} onChange={(e) => setMode(e.target.value as RecallMode)} className={field}><option value="basic">Basic (front → back)</option><option value="reversed">Basic + reversed (two cards)</option><option value="cloze">Cloze deletion (hide words)</option></select></label>
      <div className="space-y-1"><p className="text-xs text-muted">{mode === 'cloze' ? 'Text with cloze deletions' : 'Front / question'}</p><JournalRichText label="Card front" value={question} onChange={(text) => { setQuestion(text); if (mode === 'basic' && clozeNumbers(text).length) setMode('cloze'); }} recallTools autoFocus /></div>
      <div className="space-y-1"><p className="text-xs text-muted">{mode === 'cloze' ? 'Extra explanation (optional)' : 'Back / answer'}</p><JournalRichText label="Card back" value={answer} onChange={setAnswer} recallTools /></div>
      {mode === 'reversed' && <p className="text-xs text-muted">Creates two independent cards. Editing one later does not change its reverse.</p>}
      {mode === 'cloze' && <><p className="text-xs text-muted">Select words and click Cloze, or type {'{{c1::answer::optional hint}}'}. Reuse a number to hide several words together. Each number has its own schedule. Edit each generated card separately.</p><details><summary className="cursor-pointer text-xs text-accent">Preview {clozeNumbers(question).length} cloze cards</summary>{clozeNumbers(question).map((cloze) => <div key={cloze} className="my-2 rounded border border-panel-border p-3"><span className="text-xs text-muted">c{cloze}</span><RecallContent value={recallSides({ question, answer, presentation: { format: 'markdown', cloze } }).front} format="markdown" /></div>)}</details></>}

      {initialAnswer.length > 16000 && <p className="text-xs text-amber-200">The selected passage was shortened to 16,000 characters. Edit it into a concise answer.</p>}
      <p className="text-xs text-muted">{source.studyUnitId || source.noteId ? 'Linked to this source. ' : ''}New cards are available in Review immediately.</p>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex gap-2"><button type="submit" disabled={pending} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">{pending ? 'Saving…' : 'Save recall card'}</button><button type="button" disabled={pending} onClick={onClose} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted disabled:opacity-40">Cancel</button></div>
    </form>
  </dialog>;
}
/** Works with rendered text, rich text and Markdown textareas in our block editor. */
export function RecallSelection({ source, scopeSelector, beforeCreate, disabled = false }: {
  source: RecallSourceInput; scopeSelector: string; beforeCreate?: () => Promise<boolean>; disabled?: boolean;
}) {
  const [selected, setSelected] = useState<{ text: string; blockId: string | null } | null>(null);
  useEffect(() => {
    const capture = () => {
      const scopes = [...document.querySelectorAll(scopeSelector)], active = document.activeElement;
      const contains = (node: Node) => scopes.some(scope => scope.contains(node));
      if (!scopes.length || document.querySelector('dialog[data-recall-ui][open]')) return;
      if (active instanceof HTMLTextAreaElement && contains(active) && !active.closest('[data-recall-ui]')) {
        const text = active.value.slice(active.selectionStart, active.selectionEnd).trim();
        if (text) setSelected({ text, blockId: active.closest<HTMLElement>('[data-journal-block-id]')?.dataset.journalBlockId ?? null });
        return;
      }
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.anchorNode || !selection.focusNode || !contains(selection.anchorNode) || !contains(selection.focusNode)) return;
      const anchor = selection.anchorNode.nodeType === Node.ELEMENT_NODE ? selection.anchorNode as Element : selection.anchorNode.parentElement;
      if (anchor?.closest('[data-recall-ui]')) return;
      const text = selection.toString().trim();
      if (text) setSelected({ text, blockId: anchor?.closest<HTMLElement>('[data-journal-block-id]')?.dataset.journalBlockId ?? null });
    };
    document.addEventListener('selectionchange', capture); document.addEventListener('mouseup', capture); document.addEventListener('keyup', capture);
    return () => { document.removeEventListener('selectionchange', capture); document.removeEventListener('mouseup', capture); document.removeEventListener('keyup', capture); };
  }, [scopeSelector]);
  return <div data-recall-ui className="flex flex-wrap items-center gap-2">
    <RecallCreateButton disabled={disabled} beforeCreate={beforeCreate} source={{ ...source, blockId: selected?.blockId ?? null }} initialAnswer={selected?.text ?? ''} label={selected ? 'Create recall question from selection' : 'Create recall question'} />
    {selected && <><span className="max-w-64 truncate text-[11px] text-muted" title={selected.text}>{selected.text.slice(0, 120)}</span><button aria-label="Clear recall selection" type="button" className="px-1 text-xs text-muted hover:text-white" onClick={() => { setSelected(null); window.getSelection()?.removeAllRanges(); }}>×</button></>}
  </div>;
}
export function RecallSourceFocus({ scopeSelector }: { scopeSelector: string }) {
  const id = useSearchParams().get('block');
  useEffect(() => {
    if (!id) return;
    let timer: ReturnType<typeof setTimeout>, tries = 0;
    const find = () => {
      const node = [...document.querySelectorAll(scopeSelector)].map(scope => scope.querySelector<HTMLElement>(`[data-journal-block-id="${CSS.escape(id)}"]`)).find(Boolean);
      if (!node || node.closest('[inert]')) { if (tries++ < 100) timer = setTimeout(find, 100); return; }
      node.scrollIntoView({ block: 'center' }); node.focus({ preventScroll: true });
      node.animate([{ outline: '2px solid #8b7cf7' }, { outline: '2px solid transparent' }], { duration: 1800 });
    };
    find(); return () => clearTimeout(timer);
  }, [scopeSelector, id]);
  return null;
}
