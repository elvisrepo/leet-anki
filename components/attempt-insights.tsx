'use client';
/* eslint-disable @next/next/no-img-element -- Private review artifacts are served byte-for-byte without image optimization. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { InsightDetail, InsightEvidence, InsightSnapshot, InsightSummary } from '@/lib/ai-insights/contracts';
import { prepareInsightSketch } from '@/lib/ai-insights/prepare-sketch';
import { ExcalidrawCanvas } from './excalidraw-canvas';
import { MistakeCapture } from './mistakes';
import { InsightRubricReview } from './insight-rubric-review';

type ReviewSource = { input: InsightSnapshot; scene: unknown; hasSketch: boolean; missingImages: boolean };
type Listing = { reviews: InsightSummary[]; source?: ReviewSource; preparationError?: string; availability: { enabled: boolean; model: string; remaining: number; dailyLimit: number; workerOnline: boolean } };
const button = 'cursor-pointer rounded-md border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-accent hover:text-accent disabled:cursor-default disabled:opacity-40';
const active = (review: InsightSummary) => review.status === 'queued' || review.status === 'running';

export function AttemptInsights({ attemptId, label = 'AI insights' }: { attemptId: number; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" data-testid={`attempt-insights-${attemptId}`} onClick={() => setOpen(true)} className="cursor-pointer rounded-md border border-accent/30 px-2 py-0.5 text-[11px] text-accent hover:border-accent">{label}</button>
    {open && createPortal(<InsightsDialog key={attemptId} attemptId={attemptId} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

function InsightsDialog({ attemptId, onClose }: { attemptId: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [selected, setSelected] = useState('');
  const [loadedDetail, setDetail] = useState<InsightDetail | null>(null);
  const detail = loadedDetail?.id === selected ? loadedDetail : null;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeOnly, setCodeOnly] = useState(false);
  const [consent, setConsent] = useState(false);
  const [view, setView] = useState<'feedback' | 'code' | 'sketch'>('feedback');
  const [evidence, setEvidence] = useState<InsightEvidence | null>(null);
  const [preparing, setPreparing] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const source = listing?.source;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    dialog.current?.showModal(); document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = oldOverflow; previous?.focus(); };
  }, []);

  const load = useCallback(async (signal?: AbortSignal, prepare = false) => {
    const response = await fetch(`/api/attempts/${attemptId}/insights${prepare ? '?prepare=1' : ''}`, { signal, cache: 'no-store' });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not load insights');
    setListing((previous) => ({ ...data, source: prepare ? data.source : previous?.source, preparationError: prepare ? data.preparationError : previous?.preparationError }));
    setSelected((id) => data.reviews.some((review: InsightSummary) => review.id === id) ? id : data.reviews[0]?.id || '');
    return data as Listing;
  }, [attemptId]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => { void load(controller.signal, true).catch((err) => { if (!controller.signal.aborted) setError(err.message); }); }, 0);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [load]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController(); let timeout: ReturnType<typeof setTimeout>;
    let delay = 2000;
    const poll = async () => {
      try {
        const response = await fetch(`/api/insights/${selected}`, { signal: controller.signal, cache: 'no-store' });
        const data = await response.json(); if (!response.ok) throw new Error(data.error);
        if (controller.signal.aborted) return;
        setDetail(data.review);
        if (active(data.review)) { await load(controller.signal); delay = Math.min(10_000, delay + 1000); timeout = setTimeout(poll, delay); }
        else await load(controller.signal);
      } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load review'); }
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [selected, load]);
  useEffect(() => {
    if (view === 'code' && evidence?.startLine) content.current?.querySelector(`[data-review-line="${evidence.startLine}"]`)?.scrollIntoView({ block: 'center' });
  }, [view, evidence]);

  const submit = async (regenerate: boolean) => {
    if (!source || busy || !consent) return;
    setBusy(true); setPreparing(true); setError('');
    try {
      const onlyCode = codeOnly || !source.hasSketch || source.missingImages;
      const images = onlyCode ? [] : await prepareInsightSketch(source.scene);
      setPreparing(false);
      const response = await fetch(`/api/attempts/${attemptId}/insights`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceHash: source.input.sourceHash, codeOnly: onlyCode, images, ...(regenerate ? { generation: crypto.randomUUID() } : {}) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not queue review');
      await load(); setSelected(data.review.id); setView('feedback');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not request review'); }
    finally { setPreparing(false); setBusy(false); }
  };
  const remove = async () => {
    if (!detail || busy) return;
    if (!active(detail) && !window.confirm('Delete this saved review and its sketch exports?')) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/insights/${detail.id}`, { method: 'DELETE' });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      await load(); if (active(detail)) { const r = await fetch(`/api/insights/${detail.id}`); setDetail((await r.json()).review); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update review'); }
    finally { setBusy(false); }
  };
  const jump = (ref: InsightEvidence) => { setEvidence(ref); setView(ref.startLine !== null ? 'code' : 'sketch'); };
  const input = detail?.input || source?.input;
  const hasActive = listing?.reviews.some(active);
  const available = listing?.availability;
  const canSubmit = Boolean(source && available?.enabled && available.remaining > 0 && !hasActive && consent && !busy);
  return <dialog ref={dialog} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} aria-labelledby="insights-title" className="fixed inset-0 m-auto h-[min(860px,94dvh)] w-[min(1100px,96vw)] max-w-none overflow-hidden rounded-xl border border-panel-border bg-panel p-0 text-slate-200 backdrop:bg-black/75">
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-panel-border px-5 py-3">
        <div className="min-w-0"><h2 id="insights-title" className="text-base font-semibold">AI solution insights</h2><p className="truncate text-xs text-muted">Saved attempt #{attemptId}{input ? ` · ${input.title}` : ''}</p></div>
        <button type="button" className={button} aria-label="Close AI insights" onClick={onClose}>Close</button>
      </header>
      <div ref={content} className="min-h-0 flex-1 space-y-4 overflow-auto p-5 text-sm">
        {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-rose-200">{error} <button className="underline" onClick={() => { setError(''); void load(undefined, true).catch(() => setError('Could not reload insights.')); }}>Reload</button></p>}
        {!listing && !error && <p role="status" className="text-muted">Loading saved solution…</p>}
        {listing && <section className="space-y-3 rounded-lg border border-panel-border bg-black/10 p-4">
          <div className="flex flex-wrap justify-between gap-2"><p className="font-medium">Review your solution with Gemini</p><span className="text-xs text-muted">{available?.remaining}/{available?.dailyLimit} requests left today (UTC)</span></div>
          <p className="text-xs leading-relaxed text-muted">Sends saved code and comments, problem statement, sketch image and labels, and elapsed time to Google. No recording is included. Model feedback does not execute tests or change your review schedule. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer" className="text-accent underline">Gemini terms</a></p>
          {!available?.enabled && <p className="text-xs text-amber-200">Gemini is not configured. Set GEMINI_API_KEY on the server to generate reviews; saved reviews remain available.</p>}
          {available?.enabled && available.remaining === 0 && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">Daily review limit reached ({available.dailyLimit}/{available.dailyLimit} requests used). Generation is disabled until the limit resets at 00:00 UTC. Failed requests count toward this limit because they may use Gemini quota.</p>}
          {available?.enabled && !available.workerOnline && <p className="text-xs text-amber-200">The review worker is offline. Requests stay queued until it starts. Restart the app normally or run npm run insights:worker.</p>}
          {listing.preparationError && <p className="text-xs text-amber-200">{listing.preparationError}</p>}
          {source && <>
            <ul className="list-disc space-y-1 pl-4 text-xs text-muted">{source.input.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            {source.hasSketch && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={codeOnly || source.missingImages} disabled={source.missingImages || busy} onChange={(event) => setCodeOnly(event.target.checked)} />Review code only (omit sketch and labels)</label>}
            <label className="flex items-start gap-2 text-xs"><input className="mt-0.5" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />I want to send these saved inputs to Gemini for this review.</label>
            <div className="flex flex-wrap gap-2"><button className={`${button} bg-accent/15`} disabled={!canSubmit} onClick={() => void submit(listing.reviews.length > 0)}>{busy ? preparing ? 'Preparing sketch…' : 'Queuing…' : listing.reviews.length ? 'Generate another review' : 'Generate insights'}</button><span className="self-center text-[11px] text-muted">One at a time · no automatic API retries</span></div>
          </>}
        </section>}
        {listing && <div className="flex flex-wrap items-center gap-3">
          {listing.reviews.length > 0 && <label className="flex min-w-0 items-center gap-2 text-xs">Version <select aria-label="Review version" className="min-w-0 rounded border border-panel-border bg-background p-1.5" value={selected} onChange={(event) => { setSelected(event.target.value); setEvidence(null); }}>
            {listing.reviews.map((review, index) => <option key={review.id} value={review.id}>{listing.reviews.length - index} · {new Date(review.createdAt).toLocaleString()} · {review.status}</option>)}
          </select></label>}
          <div className="flex gap-1" role="group" aria-label="Review source views">{(['feedback', 'code', 'sketch'] as const).map((tab) => <button key={tab} className={`${button} ${view === tab ? 'border-accent text-accent' : ''}`} aria-pressed={view === tab} onClick={() => setView(tab)}>{tab === 'feedback' ? 'Feedback' : tab === 'code' ? 'Saved code' : 'Saved sketch'}</button>)}</div>
        </div>}
        {view === 'feedback' && detail && <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted">{detail.model} · {detail.status} · {new Date(detail.createdAt).toLocaleString()}</p><button disabled={busy} className={button} onClick={() => void remove()}>{active(detail) ? 'Cancel review' : 'Delete review'}</button></div>
          {active(detail) && <p role="status" className="rounded-lg border border-accent/30 p-4">{detail.status === 'queued' ? 'Queued. The worker spaces requests at least a minute apart to protect quota.' : 'Reviewing the saved solution…'} You can close this panel and return later.</p>}
          {detail.error && <div role="alert" className="space-y-2 rounded-lg bg-amber-500/10 p-3 text-amber-200"><p>{detail.error}</p>{detail.usage?.totalTokens !== undefined && <p className="text-xs text-muted">Provider-reported usage: {detail.usage.totalTokens} tokens.</p>}</div>}
          {detail.status === 'cancelled' && <p className="text-muted">Review cancelled. A request already sent to Gemini may still use quota.</p>}
          {detail.result && <>
            {detail.result.omittedFindings && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">{detail.result.omittedFindings} {detail.result.omittedFindings === 1 ? 'finding was' : 'findings were'} omitted because Gemini supplied no supporting evidence. The remaining feedback was retained; this does not verify its correctness.</p>}
            <p className="whitespace-pre-wrap text-base leading-relaxed">{detail.result.summary}</p>
            <p className="rounded border border-panel-border p-3 text-xs text-muted">{detail.input.testEvidence}</p>
            {detail.result.rubric ? <InsightRubricReview rubric={detail.result.rubric} onJump={jump} /> : <p className="text-xs text-muted">This saved review predates rubric-based assessments. Generate a new review explicitly to use the scored handbook rubric.</p>}
            {detail.result.strengths.length > 0 && <section><h3 className="mb-2 font-semibold">Strengths</h3><ul className="list-disc space-y-1 pl-5 text-slate-300">{detail.result.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
            <section className="space-y-3"><h3 className="font-semibold">Findings</h3>{!detail.result.findings.length && <p className="text-muted">No specific findings were returned. This is not proof of correctness.</p>}{detail.result.findings.map((finding, index) => <article key={`${detail.id}:${index}`} className="space-y-2 rounded-lg border border-panel-border p-4"><p className="text-xs uppercase text-accent">{finding.priority} · {finding.category.replace('_', ' ')}</p><h4 className="font-medium">{finding.observation}</h4><p className="whitespace-pre-wrap text-slate-300">{finding.reasoning}</p><p className="whitespace-pre-wrap text-slate-200">{finding.suggestedAction}</p><MistakeCapture attemptId={attemptId} label="Save as mistake" suggestion={{ category: finding.category === 'edge_cases' ? 'edge_case' : finding.category === 'complexity' ? 'complexity' : finding.category === 'clarity' ? 'explanation' : 'implementation', description: finding.observation.slice(0, 2000), followUp: finding.suggestedAction.slice(0, 2000) }} /><div className="flex flex-wrap gap-2">{finding.evidence.map((ref, i) => <button key={i} className={button} onClick={() => jump(ref)}>{ref.startLine !== null ? `Lines ${ref.startLine}–${ref.endLine}` : ref.elementIds.length ? `Sketch: ${ref.elementIds.map((id) => detail.input.labels.find((label) => label.id === id)?.text || id).join(', ').slice(0, 120)}` : ref.cropId}</button>)}</div></article>)}</section>
            <section><h3 className="mb-2 font-semibold">Complexity</h3><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="text-muted"><th className="p-2">Measure</th><th className="p-2">Your claim</th><th className="p-2">Reviewer assessment</th></tr></thead><tbody><tr><th className="p-2">Time</th><td className="p-2">{detail.result.complexity.claimedTime}</td><td className="p-2">{detail.result.complexity.assessedTime}</td></tr><tr><th className="p-2">Space</th><td className="p-2">{detail.result.complexity.claimedSpace}</td><td className="p-2">{detail.result.complexity.assessedSpace}</td></tr></tbody></table></div><p className="mt-2 whitespace-pre-wrap text-slate-300">{detail.result.complexity.reasoning}</p></section>
            <section><h3 className="mb-2 font-semibold">Next practice</h3><ol className="list-decimal space-y-1 pl-5">{detail.result.nextActions.map((item, i) => <li key={i}>{item}</li>)}</ol></section>
            <section><h3 className="mb-2 font-semibold">Limitations</h3><ul className="list-disc space-y-1 pl-5 text-xs text-muted">{[...new Set([...detail.input.warnings, ...detail.result.limitations])].map((item) => <li key={item}>{item}</li>)}</ul></section>
            {detail.usage?.totalTokens !== undefined && <p className="text-[11px] text-muted">Provider-reported usage: {detail.usage.totalTokens} tokens</p>}
          </>}
        </section>}
        {view === 'feedback' && !selected && listing && <p className="text-muted">No saved AI reviews for this attempt yet.</p>}
        {view === 'code' && input && <section><p className="mb-2 text-xs text-muted">Saved Python code · {input.durationSeconds === null ? 'no elapsed time' : `${input.durationSeconds}s elapsed`}</p><pre className="overflow-x-auto rounded-lg bg-black/25 p-3 text-xs leading-6">{input.code.split(/\r\n?|\n/).map((line, i) => <span key={i} data-review-line={i + 1} className={`block min-w-max ${evidence?.startLine && i + 1 >= evidence.startLine && i + 1 <= evidence.endLine! ? 'bg-accent/20' : ''}`}><span className="mr-4 inline-block w-8 select-none text-right text-muted">{i + 1}</span>{line || ' '}</span>)}</pre></section>}
        {view === 'sketch' && <section className="space-y-3">
          {detail?.imageIds.length ? detail.imageIds.map((id) => <div key={id} className={evidence?.cropId === id ? 'rounded border-2 border-accent' : ''}><p className="text-xs text-muted">{id} · exact submitted image</p><img src={`/api/insights/${detail.id}/images/${id}`} alt={`Submitted saved sketch ${id}`} className="mt-2 max-w-full rounded bg-white" /></div>) : !detail && source?.hasSketch && !source.missingImages ? <div className="h-96 overflow-hidden rounded border border-panel-border"><ExcalidrawCanvas initialScene={source.scene} readOnly fitContent hideToolbar /></div> : <p className="text-muted">No sketch image was submitted for this review.</p>}
          {input?.labels.map((label) => <p key={label.id} className={`whitespace-pre-wrap rounded p-2 text-xs ${evidence?.elementIds.includes(label.id) ? 'border border-accent bg-accent/10' : 'text-muted'}`}>{label.text} <span className="font-mono opacity-60">({label.id})</span></p>)}
        </section>}
      </div>
    </div>
  </dialog>;
}
