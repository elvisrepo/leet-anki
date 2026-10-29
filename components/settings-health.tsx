'use client';

import { useEffect, useState } from 'react';
import type { HealthCheck, HealthReport } from '@/lib/desktop-health';

const statusLabel = { ok: 'Healthy', warning: 'Attention', error: 'Problem', unknown: 'Unknown' };
const statusColor = { ok: 'bg-emerald-400/10 text-emerald-300', warning: 'bg-amber-400/10 text-amber-300', error: 'bg-rose-400/10 text-rose-300', unknown: 'bg-white/5 text-muted' };
function bytes(value: number) { return `${(value / 1024 ** 3).toFixed(1)} GB`; }
function Check({ label, check, children }: { label: string; check: HealthCheck; children?: React.ReactNode }) {
  return <div className="border-t border-panel-border py-4 first:border-0 first:pt-0 last:pb-0">
    <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium text-slate-200">{label}</h4><span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusColor[check.status]}`}>{statusLabel[check.status]}</span></div>
    <p className="mt-1 text-xs leading-relaxed text-muted">{check.message}</p>
    {check.lastSuccessAt && <p className="mt-1 text-[11px] text-muted">Last successful check: {new Date(check.lastSuccessAt).toLocaleString()}</p>}
    {children}
  </div>;
}
export function SettingsHealth({ desktop }: { desktop: boolean }) {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    async function check() {
      try {
        const response = await fetch('/api/desktop/diagnostics', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Health checks are unavailable. Sign in if required, then try again.');
        const result = await response.json();
        if (active) { setReport(result); setError(''); }
      } catch (failure) { if (active) setError(controller.signal.aborted ? 'Health check timed out. Check the local server and try again.' : failure instanceof Error ? failure.message : 'Could not check health.'); }
      finally { clearTimeout(timer); if (active) setBusy(false); }
    }
    void check();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [attempt]);
  return <div className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6" data-testid="desktop-health">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-medium text-white">Health check</h3><p className="mt-1 text-xs text-muted">Database, workers, storage, and the selected build.</p></div><button type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); setAttempt((value) => value + 1); }} className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50">{busy ? 'Checking…' : 'Check again'}</button></div>
    {error && <p role="alert" className="mb-4 text-sm text-amber-300">{error}</p>}
    {report && <div aria-busy={busy} className={busy ? 'opacity-60' : ''}>
      <Check label="Database" check={report.database} />
      <Check label="AI review worker" check={report.workers.ai} />
      <Check label="Daily-journal worker" check={report.workers.journal} />
      {report.storage.map((storage) => <Check key={storage.label} label={storage.label} check={storage}>
        {storage.freeBytes !== null && storage.totalBytes !== null && <p className="mt-1 text-xs text-slate-300">{bytes(storage.freeBytes)} free of {bytes(storage.totalBytes)}</p>}
        <p className="mt-1 break-all text-[11px] text-muted">{storage.path}</p>
      </Check>)}
      <Check label="Production build" check={report.build}><div className="mt-2 space-y-1 text-[11px] text-muted"><div className="break-all">Running: {report.build.running || 'Development'}</div><div className="break-all">Selected: {report.build.selected || 'None'}</div></div></Check>
      <p className="mt-4 text-[11px] text-muted">Checked {new Date(report.checkedAt).toLocaleTimeString()}. Shared folders can show the same free space because they use the same disk.</p>
    </div>}
    <p className="mt-4 text-xs leading-relaxed text-muted">Checks do not submit an AI review or test your Gemini API key.</p>
    {desktop && <a href="leetanki-desktop://health" target="_blank" rel="noopener" className="mt-4 inline-flex text-sm text-accent outline-none hover:underline focus-visible:ring-2 focus-visible:ring-accent">Open desktop diagnostics & logs ↗</a>}
  </div>;
}
