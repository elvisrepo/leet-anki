'use client';

import { hasPendingRichTextUploads } from '@/lib/pending-rich-text-uploads';
import dynamic from 'next/dynamic';
import { plainToMarkdown } from '@/lib/recall-presentation';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, useTransition, type Ref } from 'react';
import { updateProblemNotes } from '@/app/actions';
import { BROWSER_NOTE_SAVED } from '@/lib/browser-selection';
import { notifyKnowledgeChanged } from './knowledge-context';
import { Button } from '@/components/ui';

const RichText = dynamic(()=>import('./journal-rich-text').then(module=>module.JournalRichText),{ssr:false});
const textareaClass =
  'w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent';

export type NotesFormHandle = { flush(): Promise<boolean> };
export function NotesForm({
  problemId,
  initial,
  design = false,
  saveRef,
}: {
  saveRef?: Ref<NotesFormHandle>;
  problemId: number;
  initial: { keyInsight: string; commonMistake: string; notes: string; notesFormat?: 'plain'|'markdown' };
  design?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const labels = design
    ? {
        keyInsight: 'Key decision',
        keyInsightPlaceholder: 'The core design choice you would defend in the interview…',
        commonMistake: 'What I missed',
        commonMistakePlaceholder: 'Requirement, bottleneck, or tradeoff you forgot…',
        notes: 'Design notes',
        notesPlaceholder: 'Requirements, API, scale math, tradeoffs…',
      }
    : {
        keyInsight: 'Key insight',
        keyInsightPlaceholder: 'The one idea that unlocks this problem…',
        commonMistake: 'Common mistake',
        commonMistakePlaceholder: 'Where you went wrong last time…',
        notes: 'Notes',
        notesPlaceholder: 'Pseudocode, complexity, edge cases…',
      };
  const [keyInsight, setKeyInsight] = useState(initial.keyInsight);
  const [commonMistake, setCommonMistake] = useState(initial.commonMistake);
  const [content, setContent] = useState({notes: initial.notes, format: initial.notesFormat || 'plain' as 'plain'|'markdown'});
  const notes=content.notes;
  const setNotes=(notes:string)=>setContent(before=>({...before,notes}));
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  useEffect(() => {
    const saved = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.problemId !== problemId || typeof detail.appended !== 'string') return;
      setContent(before => { const current = before.format === 'markdown' ? before.notes : plainToMarkdown(before.notes); return {format:'markdown',notes: current.includes(detail.appended) ? current : `${current.trimEnd()}${current.trim() ? '\n\n---\n\n' : ''}${detail.appended}`}; });
      setStatus('idle');
    };
    const node=root.current; if(node) node.dataset.problemNotesReady='true';
    document.addEventListener(BROWSER_NOTE_SAVED, saved); return () => { if(node) delete node.dataset.problemNotesReady; document.removeEventListener(BROWSER_NOTE_SAVED, saved); };
  }, [problemId]);

  const current = useRef({ keyInsight, commonMistake, notes, notesFormat: content.format });
  const saved = useRef(JSON.stringify({ keyInsight: initial.keyInsight, commonMistake: initial.commonMistake, notes: initial.notes, notesFormat: initial.notesFormat || 'plain' }));
  const saving = useRef<Promise<boolean> | null>(null);
  useEffect(() => { current.current = { keyInsight, commonMistake, notes, notesFormat: content.format }; }, [keyInsight, commonMistake, notes, content.format]);
  const flush = useCallback(async (): Promise<boolean> => {
    if (saving.current) return saving.current;
    if (saved.current === JSON.stringify(current.current)) return true;
    if (hasPendingRichTextUploads()) { setStatus('error'); return false; }
    const request = (async () => {
      try {
        while (saved.current !== JSON.stringify(current.current)) {
          const value = current.current, snapshot = JSON.stringify(value);
          const result = await updateProblemNotes({ problemId, ...value });
          if (!result.ok) { setStatus('error'); return false; }
          saved.current = snapshot;
        }
        setStatus('saved'); notifyKnowledgeChanged(); return true;
      } catch { setStatus('error'); return false; }
    })().finally(() => { saving.current = null; });
    saving.current = request; return request;
  }, [problemId]);
  useImperativeHandle(saveRef, () => ({ flush }), [flush]);
  const save = () => { setStatus('idle'); startTransition(async () => { await flush(); }); };

  return (
    <div ref={root} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-emerald-400">
          {labels.keyInsight}
        </span>
        <textarea
          rows={2}
          aria-label={labels.keyInsight}
          value={keyInsight}
          onChange={(e) => setKeyInsight(e.target.value)}
          placeholder={labels.keyInsightPlaceholder}
          className={textareaClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-rose-400">
          {labels.commonMistake}
        </span>
        <textarea
          rows={2}
          aria-label={labels.commonMistake}
          value={commonMistake}
          onChange={(e) => setCommonMistake(e.target.value)}
          placeholder={labels.commonMistakePlaceholder}
          className={textareaClass}
        />
      </label>
      <section data-journal-block-id="notes" data-problem-notes data-notes-format={content.format} aria-label={`${labels.notes} content`}>
        <div className="mb-1 flex items-center justify-between gap-3"><span className="text-xs font-medium text-muted">{labels.notes}</span>{content.format === 'plain' && <button type="button" className="text-xs text-accent" onClick={()=>setContent({notes:plainToMarkdown(notes),format:'markdown'})}>Use rich text</button>}</div>
        {content.format === 'markdown' ? <RichText label={labels.notes} value={notes} onChange={setNotes} initialMode="preview" recallTools /> : <textarea rows={4} aria-label={labels.notes} value={notes} onChange={event=>setNotes(event.target.value)} placeholder={labels.notesPlaceholder} className={textareaClass} />}
      </section>
      <div className="flex items-center gap-3">
        <Button type="button" onClick={save} disabled={pending} size="sm">
          {pending ? 'Saving…' : 'Save notes'}
        </Button>
        {status === 'saved' && <span className="text-xs text-emerald-400">Saved</span>}
        {status === 'error' && <span className="text-xs text-rose-400">Could not save — try again</span>}
      </div>
    </div>
  );
}
