'use client';

import { useState, useTransition } from 'react';
import { updateProblemNotes } from '@/app/actions';
import { Button } from '@/components/ui';

const textareaClass =
  'w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent';

export function NotesForm({
  problemId,
  initial,
}: {
  problemId: number;
  initial: { keyInsight: string; commonMistake: string; notes: string };
}) {
  const [keyInsight, setKeyInsight] = useState(initial.keyInsight);
  const [commonMistake, setCommonMistake] = useState(initial.commonMistake);
  const [notes, setNotes] = useState(initial.notes);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  const save = () => {
    setStatus('idle');
    startTransition(async () => {
      const res = await updateProblemNotes({ problemId, keyInsight, commonMistake, notes });
      setStatus(res.ok ? 'saved' : 'error');
    });
  };

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-emerald-400">Key insight</span>
        <textarea
          rows={2}
          value={keyInsight}
          onChange={(e) => setKeyInsight(e.target.value)}
          placeholder="The one idea that unlocks this problem…"
          className={textareaClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-rose-400">Common mistake</span>
        <textarea
          rows={2}
          value={commonMistake}
          onChange={(e) => setCommonMistake(e.target.value)}
          placeholder="Where you went wrong last time…"
          className={textareaClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted">Notes</span>
        <textarea
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Pseudocode, complexity, edge cases…"
          className={textareaClass}
        />
      </label>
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
