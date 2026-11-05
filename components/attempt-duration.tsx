'use client';
import { useState } from 'react';
import { saveAttemptDuration } from '@/app/attempt-actions';
import { formatDurationLabel, MAX_TIMER_SECONDS } from '@/lib/solve-timer';
export function AttemptDuration({ attemptId, problemId, durationSeconds, recordingSeconds }: { attemptId: number; problemId: number; durationSeconds: number | null; recordingSeconds: number | null }) {
  const [value, setValue] = useState(durationSeconds), [editing, setEditing] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [minutes, setMinutes] = useState(''), [seconds, setSeconds] = useState('');
  const open = () => { const initial = value ?? recordingSeconds ?? 0; setMinutes(String(Math.floor(initial / 60))); setSeconds(String(initial % 60)); setError(''); setEditing(true); };
  const save = async (next: number | null) => {
    setPending(true); setError('');
    try { const result = await saveAttemptDuration({ attemptId, problemId, durationSeconds: next, expectedDurationSeconds: value }); if (!result.ok) { setError(result.error); return; } setValue(result.durationSeconds); setEditing(false); }
    catch { setError('Could not save the attempt time. Please try again.'); } finally { setPending(false); }
  };
  if (!editing) return <button type="button" data-attempt-duration={attemptId} onClick={open} aria-label="Edit attempt duration" title={value === null && recordingSeconds !== null ? 'Recording length shown. Click to set time spent.' : 'Edit time spent'} className="flex shrink-0 items-center gap-1 rounded px-1 text-xs text-muted tabular-nums hover:bg-white/5 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">{value !== null ? formatDurationLabel(value) : recordingSeconds !== null ? formatDurationLabel(recordingSeconds) : 'Add time'}<svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m15 4 5 5M4 20l4-1 12-12a2 2 0 0 0-4-4L4 15v5Z" /></svg></button>;
  return <form data-attempt-duration-editor={attemptId} className="max-w-full rounded-lg border border-panel-border bg-background p-2.5" aria-label="Edit attempt time" onKeyDown={event => { if (event.key === 'Escape' && !pending) { event.preventDefault(); setEditing(false); } }} onSubmit={event => {
    event.preventDefault(); const m = Number(minutes), s = Number(seconds), total = m * 60 + s;
    if (!/^\d+$/.test(minutes) || !/^\d+$/.test(seconds) || !Number.isInteger(total) || m < 0 || s < 0 || s > 59 || total > MAX_TIMER_SECONDS) { setError('Use whole minutes and 0–59 seconds, up to 24 hours.'); return; }
    void save(total);
  }}>
    <fieldset disabled={pending} className="flex flex-wrap items-end gap-2 text-xs disabled:opacity-60"><label className="space-y-1"><span className="block text-muted">Minutes</span><input autoFocus aria-label="Attempt minutes" type="number" inputMode="numeric" min="0" max="1440" step="1" required value={minutes} onChange={event => setMinutes(event.target.value)} className="w-20 rounded border border-panel-border bg-panel px-2 py-1.5 text-slate-200" /></label><label className="space-y-1"><span className="block text-muted">Seconds</span><input aria-label="Attempt seconds" type="number" inputMode="numeric" min="0" max="59" step="1" required value={seconds} onChange={event => setSeconds(event.target.value)} className="w-16 rounded border border-panel-border bg-panel px-2 py-1.5 text-slate-200" /></label><button type="submit" className="rounded bg-accent px-2.5 py-1.5 text-white">{pending ? 'Saving…' : 'Save time'}</button><button type="button" onClick={() => setEditing(false)} className="px-1 py-1.5 text-muted">Cancel</button>{value !== null && <button type="button" onClick={() => { void save(null); }} className="px-1 py-1.5 text-muted">Clear time</button>}</fieldset>
    <p className="mt-2 text-[10px] text-muted">Total time spent, including work before the timer. Recording length stays the same.</p>{error && <p role="alert" className="mt-2 text-xs text-amber-200">{error}</p>}
  </form>;
}
