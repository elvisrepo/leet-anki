'use client';
import { useState, useTransition } from 'react';
import { deleteAttempt } from '@/app/attempt-actions';

export function AttemptDelete({ attemptId, problemId }: { attemptId: number; problemId: number }) {
  const [confirming, setConfirming] = useState(false), [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const buttonClass = 'cursor-pointer rounded-lg border border-panel-border px-2 py-1 text-xs text-muted hover:border-rose-500/60 hover:text-rose-300 disabled:opacity-50';
  if (!confirming) return <button type="button" aria-label="Delete attempt" className={buttonClass} onClick={() => setConfirming(true)}>Delete</button>;
  return <div role="group" aria-label="Confirm attempt deletion" className="max-w-sm space-y-2 rounded-lg border border-rose-500/30 bg-panel p-3 text-xs">
    <p className="text-slate-200">Delete this attempt and its saved code, sketch, recording, and AI review? Progress and review scheduling will be recalculated. Problem notes and captured mistakes stay.</p>
    <div className="flex gap-2"><button type="button" disabled={pending} className={buttonClass} onClick={() => startTransition(async () => {
      setError('');
      try { const result = await deleteAttempt({ attemptId, problemId }); if (!result.ok) setError(result.error); }
      catch { setError('Could not delete the attempt. Please try again.'); }
    })}>{pending ? 'Deleting…' : 'Delete attempt'}</button><button type="button" disabled={pending} className={buttonClass} onClick={() => { setConfirming(false); setError(''); }}>Cancel</button></div>
    {error && <p role="alert" className="text-amber-200">{error}</p>}
  </div>;
}
