'use client';

import { useActionState, useEffect, useState } from 'react';
import { updateSettings, type UpdateSettingsResult } from '@/app/actions';
import { Button } from '@/components/ui';

type Preferences = { timezone: string; dailyNewTarget: number; dailyReviewCap: number; scheduler: 'ladder' | 'sm2' };
type Draft = { timezone: string; dailyNewTarget: string; dailyReviewCap: string; scheduler: 'ladder' | 'sm2' };
const draftOf = (value: Preferences): Draft => ({ ...value, dailyNewTarget: String(value.dailyNewTarget), dailyReviewCap: String(value.dailyReviewCap) });
const inputClass = 'w-full rounded-lg border border-panel-border bg-background px-3 py-2.5 text-sm text-slate-200 outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:opacity-60';

export function SettingsForm({ initial, timezones }: { initial: Preferences; timezones: string[] }) {
  const [values, setValues] = useState(() => draftOf(initial));
  const [saved, setSaved] = useState(() => draftOf(initial));
  const signature = JSON.stringify(values);
  const dirty = signature !== JSON.stringify(saved);
  const [state, formAction, pending] = useActionState<(UpdateSettingsResult & { signature: string }) | undefined, FormData>(async (_previous, data) => {
    const submitted = { timezone: String(data.get('timezone')), dailyNewTarget: String(data.get('dailyNewTarget')), dailyReviewCap: String(data.get('dailyReviewCap')), scheduler: String(data.get('scheduler')) as Draft['scheduler'] };
    try {
      const result = await updateSettings(data);
      if (result.ok) setSaved(submitted);
      return { ...result, signature: JSON.stringify(submitted) };
    } catch { return { ok: false, error: 'Could not save settings. Try again.', signature: JSON.stringify(submitted) }; }
  }, undefined);
  const [deviceZone, setDeviceZone] = useState('');
  useEffect(() => {
    // Browser-only value after hydration; the zone list itself is supplied by the server.
    const timeout = setTimeout(() => setDeviceZone(Intl.DateTimeFormat().resolvedOptions().timeZone), 0);
    return () => clearTimeout(timeout);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const zones = [...new Set(['UTC', ...timezones, initial.timezone, ...(deviceZone ? [deviceZone] : [])])].sort();
  const groups = [...new Set(zones.map((zone) => zone.split('/')[0]))];
  const field = <K extends keyof Draft>(key: K, value: Draft[K]) => setValues((previous) => ({ ...previous, [key]: value }));
  const error = state && !state.ok && state.signature === signature ? state.error : null;

  return <form action={formAction} className="space-y-5" data-testid="study-settings-form">
    <div><h2 className="text-xl font-semibold text-white">Your study rhythm</h2><p className="mt-1.5 text-sm text-muted">A manageable daily plan, with reviews that fit the way you learn.</p></div>
    <fieldset disabled={pending} className="min-w-0 space-y-5">
      <section className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6" aria-labelledby="daily-goals-title">
        <div className="mb-5"><h3 id="daily-goals-title" className="text-sm font-semibold text-slate-100">Daily goals</h3><p className="mt-1 text-xs text-muted">Balance new material with what you’ve already learned.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-panel-border bg-background/50 p-4"><label htmlFor="daily-new-target" className="text-xs font-medium text-slate-300">New problems per day</label><div className="mt-3 flex items-center gap-3"><input id="daily-new-target" name="dailyNewTarget" type="number" min={0} max={50} required value={values.dailyNewTarget} onChange={(event) => field('dailyNewTarget', event.target.value)} aria-describedby="daily-new-help" className={`${inputClass} max-w-24 text-lg font-semibold tabular-nums`} /><span className="text-xs text-muted">new problems</span></div><p id="daily-new-help" className="mt-3 text-xs leading-relaxed text-muted">Suggested each day. Set to 0 to focus on reviews. <span className="text-slate-500">0–50</span></p></div>
          <div className="rounded-lg border border-panel-border bg-background/50 p-4"><label htmlFor="daily-review-cap" className="text-xs font-medium text-slate-300">Daily review cap</label><div className="mt-3 flex items-center gap-3"><input id="daily-review-cap" name="dailyReviewCap" type="number" min={1} max={200} required value={values.dailyReviewCap} onChange={(event) => field('dailyReviewCap', event.target.value)} aria-describedby="daily-review-help" className={`${inputClass} max-w-24 text-lg font-semibold tabular-nums`} /><span className="text-xs text-muted">reviews at most</span></div><p id="daily-review-help" className="mt-3 text-xs leading-relaxed text-muted">Maximum reviews shown in one session. <span className="text-slate-500">1–200</span></p></div>
        </div>
      </section>
      <section className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6" aria-labelledby="review-method-title">
        <h3 id="review-method-title" className="text-sm font-semibold text-slate-100">Review method</h3><p className="mt-1 text-xs text-muted">Choose how the next review date is calculated after an attempt.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">{([
          { value: 'ladder', title: 'Ladder', detail: 'A predictable progression', description: 'Fixed interval steps based on your outcome and success streak.' },
          { value: 'sm2', title: 'Adaptive · SM-2', detail: 'Adapts to each problem', description: 'Intervals adjust as a problem becomes easier or harder for you.' },
        ] as const).map((method) => <label key={method.value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${values.scheduler === method.value ? 'border-accent/70 bg-accent/[0.06]' : 'border-panel-border hover:border-slate-600'}`}><input type="radio" name="scheduler" value={method.value} checked={values.scheduler === method.value} onChange={() => field('scheduler', method.value)} className="mt-1 shrink-0 accent-[var(--accent)]" /><span><span className="block text-sm font-medium text-slate-100">{method.title}</span><span className="mt-1 block text-[11px] text-accent">{method.detail}</span><span className="mt-2 block text-xs leading-relaxed text-muted">{method.description}</span></span></label>)}</div>
        <p className="mt-4 flex gap-2 text-xs leading-relaxed text-muted"><span aria-hidden="true" className="text-accent">↳</span>Switching keeps existing review dates. Your new method applies when you next rate a problem.</p>
      </section>
      <section className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6" aria-labelledby="study-day-title">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h3 id="study-day-title" className="text-sm font-semibold text-slate-100">Your study day</h3><p className="mt-1 text-xs text-muted">Streaks, daily goals, and the calendar follow this timezone.</p></div>{deviceZone && deviceZone !== values.timezone && <button type="button" onClick={() => field('timezone', deviceZone)} className="cursor-pointer text-xs text-accent underline-offset-4 hover:underline">Use device timezone</button>}</div>
        <label htmlFor="study-timezone" className="mb-2 block text-xs font-medium text-slate-300">Timezone</label>
        <select id="study-timezone" name="timezone" value={values.timezone} onChange={(event) => field('timezone', event.target.value)} className={inputClass} aria-describedby="timezone-help">{groups.map((group) => <optgroup key={group} label={group.replaceAll('_', ' ')}>{zones.filter((zone) => zone.split('/')[0] === group).map((zone) => <option key={zone} value={zone}>{zone.split('/').slice(1).join(' / ').replaceAll('_', ' ') || zone}</option>)}</optgroup>)}</select>
        <p id="timezone-help" className="mt-2 text-xs text-muted">A new study day begins at midnight in <span className="text-slate-300">{values.timezone.replaceAll('_', ' ')}</span>. Daylight-saving changes are handled automatically.</p>
      </section>
    </fieldset>
    <div className="sticky bottom-20 z-10 rounded-xl border border-panel-border bg-panel/95 p-4 shadow-lg backdrop-blur md:bottom-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-muted"><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${pending ? 'animate-pulse bg-accent' : dirty ? 'bg-amber-300' : 'bg-emerald-400'}`} />{pending ? 'Saving your preferences…' : dirty ? 'You have unsaved changes' : 'All changes saved'}</p><div className="flex items-center gap-2">{dirty && <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setValues(saved)}>Discard</Button>}<Button type="submit" size="sm" disabled={pending || !dirty}>{pending ? 'Saving…' : 'Save changes'}</Button></div></div>
      {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
    </div>
  </form>;
}
