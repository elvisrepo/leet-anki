'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

export type SettingsInsightsStatus = { enabled: boolean; model: string; dailyLimit: number; remaining: number; workerOnline: boolean };
export function SettingsInsights({ status }: { status: SettingsInsightsStatus }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const used = Math.max(0, status.dailyLimit - status.remaining);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">AI insights</h2><p className="mt-1.5 text-sm text-muted">Feedback on your saved code, comments, and sketch.</p></div><Button size="sm" variant="secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? 'Refreshing…' : 'Refresh status'}</Button></div>
    <div className="overflow-hidden rounded-xl border border-panel-border bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-panel-border p-5 sm:p-6"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-lg text-accent" aria-hidden="true">✧</div><div><h3 className="font-medium text-white">Google Gemini</h3><p className="mt-1 max-w-full break-all font-mono text-xs text-muted">{status.model}</p></div></div><span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs ${status.enabled ? 'bg-emerald-400/10 text-emerald-300' : 'bg-white/5 text-muted'}`}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.enabled ? 'bg-emerald-400' : 'bg-slate-500'}`} />{status.enabled ? 'Key configured' : 'Not configured'}</span></div>
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4"><div><h3 className="text-sm font-medium">Review worker</h3><p className="mt-1 text-xs text-muted">Processes requests after you choose Generate insights.</p></div><span className={`shrink-0 text-xs ${status.workerOnline && status.enabled ? 'text-emerald-300' : 'text-amber-200'}`}>{!status.enabled ? 'Disabled' : status.workerOnline ? 'Online' : 'Offline'}</span></div>
        {status.enabled && !status.workerOnline && <p className="rounded-lg bg-amber-400/5 p-3 text-xs leading-relaxed text-amber-200">Requests will stay queued until the review worker is running. Restart the app or start the worker on your server.</p>}
        <div className="border-t border-panel-border pt-5"><div className="mb-2 flex items-baseline justify-between gap-3"><h3 className="text-sm font-medium">Today’s usage</h3><p className="text-xs text-muted"><span className="font-medium text-slate-200">{used}</span> / {status.dailyLimit} requests</p></div><div role="progressbar" aria-label="Daily AI review requests used" aria-valuenow={used} aria-valuemin={0} aria-valuemax={status.dailyLimit} className="h-2 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, used / status.dailyLimit * 100)}%` }} /></div><p className="mt-2 text-xs text-muted">{status.remaining > 0 ? `${status.remaining} request${status.remaining === 1 ? '' : 's'} remaining.` : 'Daily limit reached. Saved feedback is still available.'} Resets at 00:00 UTC.</p></div>
      </div>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">{[['You’re in control', 'Reviews run only when you request them.'], ['Gentle on quota', 'One at a time, at least a minute apart.'], ['No surprise retries', 'Failed requests wait for your next action.']].map(([title, description]) => <div key={title} className="rounded-xl border border-panel-border bg-panel p-4"><h3 className="text-xs font-medium text-slate-200">{title}</h3><p className="mt-1.5 text-xs leading-relaxed text-muted">{description}</p></div>)}</div>
    <p className="text-xs leading-relaxed text-muted">Generate a review from a problem’s attempt history, or choose Review last attempt in the solve workspace. Your code and sketch go to Google; recordings are excluded. Failed requests count toward the daily limit.</p>
    <details className="rounded-xl border border-panel-border text-xs text-muted"><summary className="cursor-pointer p-4 font-medium text-slate-300">Connection & server configuration</summary><div className="space-y-2 border-t border-panel-border p-4 leading-relaxed"><p>Connection status shows whether a key is configured and the worker is reachable. It doesn’t make a test request or check Google’s quota.</p><p>Manage <code className="text-slate-300">GEMINI_API_KEY</code>, <code className="text-slate-300">GEMINI_INSIGHTS_MODEL</code>, and <code className="text-slate-300">GEMINI_INSIGHTS_DAILY_LIMIT</code> in your server environment, then restart the app. The API key stays on the server.</p></div></details>
  </div>;
}
