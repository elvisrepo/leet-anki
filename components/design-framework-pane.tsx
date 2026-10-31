'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { DESIGN_PHASES, formatClock, type DesignPhase } from '@/lib/design';
import runbook from '@/lib/design-runbook.json';
import { DesignScaleGate } from './design-scale-gate';

export interface DesignFrameworkState {
  activeIndex: number;
  phaseSeconds: number[];
  running: boolean;
  completed: ReadonlySet<number>;
  deliverables: ReadonlySet<string>;
}
const button = 'cursor-pointer rounded-lg border border-panel-border px-2.5 py-1.5 text-xs transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent';

export function DesignFrameworkPane({ textScale = 1, state, onSelect, onToggleDeliverable, onStart, onPause, onNext }: {
  textScale?: number; state: DesignFrameworkState; onSelect: (index: number) => void;
  onToggleDeliverable: (phase: DesignPhase, deliverable: string) => void;
  onStart: () => void; onPause: () => void; onNext: () => void;
}) {
  const [tab, setTab] = useState<'run' | 'playbook' | 'scale'>('run');
  const [reference, setReference] = useState<string | null>(null);
  const total = state.phaseSeconds.reduce((sum, seconds) => sum + seconds, 0);
  const target = DESIGN_PHASES.reduce((sum, phase) => sum + phase.minutes * 60, 0);
  const active = DESIGN_PHASES[state.activeIndex];
  const elapsed = state.phaseSeconds[state.activeIndex] ?? 0;
  const done = state.completed.has(state.activeIndex);
  const progress = Math.min(100, total / target * 100);
  function openReference(id: string) { setReference(id); setTab('playbook'); }
  return <div style={{ zoom: textScale }} className="flex min-h-0 flex-1 flex-col">
    <div className="shrink-0 space-y-3 border-b border-panel-border bg-panel px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="text-sm font-semibold text-white">System design runbook</h2><p className="mt-0.5 text-[11px] text-muted">{state.completed.size}/{DESIGN_PHASES.length} phases · {target / 60} min target</p></div>
        <span className={cn('font-mono text-lg tabular-nums', total > target ? 'text-amber-300' : 'text-white')}>{formatClock(total)}</span>
      </div>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-label="Phase time budgets">{DESIGN_PHASES.map(phase => <span key={phase.key} title={`${phase.label}: ${phase.minutes} min`} style={{ flex: phase.minutes, backgroundColor: phase.color }} />)}</div>
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Runbook views">{(['run', 'playbook', 'scale'] as const).map(value => <button key={value} id={`runbook-tab-${value}`} role="tab" aria-selected={tab === value} aria-controls={`runbook-panel-${value}`} tabIndex={tab === value ? 0 : -1} onKeyDown={event => {
        const tabs = ['run', 'playbook', 'scale'] as const;
        const index = tabs.indexOf(value);
        const next = event.key === 'ArrowRight' ? tabs[(index + 1) % 3] : event.key === 'ArrowLeft' ? tabs[(index + 2) % 3] : event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[2] : null;
        if (!next) return; event.preventDefault(); setTab(next); document.getElementById(`runbook-tab-${next}`)?.focus();
      }} onClick={() => { setTab(value); if (value === 'playbook') setReference(null); }} className={cn(button, tab === value ? 'border-accent/40 bg-accent/15 text-accent' : 'text-muted')}>{value === 'run' ? 'Run' : value === 'scale' ? 'Scale gate' : 'Playbook'}</button>)}</div>
      <div className="rounded-lg border border-panel-border bg-black/15 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium" style={{ color: active.color }}>{state.activeIndex + 1}. {active.label}</span><span className={cn('font-mono text-[11px]', elapsed > active.minutes * 60 ? 'text-amber-300' : 'text-muted')}>{formatClock(elapsed)} / {active.minutes}:00</span></div>
        <div className="mt-2 flex flex-wrap items-center gap-2"><button onClick={state.running ? onPause : onStart} className={button}>{state.running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start phase'}</button><button onClick={onNext} className={cn(button, 'border-accent/40 bg-accent text-white')}>{state.activeIndex === DESIGN_PHASES.length - 1 ? 'Finish session' : 'Complete & next →'}</button><span className="text-[10px] text-muted">{state.running ? 'Running' : done ? 'Completed' : 'Paused'}</span></div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/5"><div className="h-full bg-accent transition-[width]" style={{ width: `${progress}%` }} /></div>
        {total >= target - 120 && <p className="mt-2 text-[11px] text-amber-300">Protect the recap: state your trade-offs and remaining risks.</p>}
      </div>
    </div>
    <div id={`runbook-panel-${tab}`} role="tabpanel" aria-labelledby={`runbook-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto p-3">
      {tab === 'run' && <>
        <p className="mb-3 text-[11px] leading-relaxed text-muted">Scope first. Make the happy path work before scaling. Use the checklist to leave each phase with something concrete.</p>
        <ol className="space-y-2">{DESIGN_PHASES.map((phase, index) => {
          const selected = index === state.activeIndex;
          const checked = phase.deliverables.filter(item => state.deliverables.has(`${phase.key}:${item}`)).length;
          return <li key={phase.key} className="overflow-hidden rounded-xl border border-panel-border border-l-[3px]" style={{ borderLeftColor: phase.color }}>
            <button type="button" onClick={() => onSelect(index)} aria-expanded={selected} aria-controls={`runbook-phase-${phase.key}`} className={cn('flex w-full cursor-pointer items-center gap-2 p-3 text-left hover:bg-white/5', selected && 'bg-white/[0.04]')}>
              <span className="font-mono text-xs" style={{ color: phase.color }}>{state.completed.has(index) ? '✓' : String(index + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">{phase.label}</span><span className="text-[10px] text-muted">{checked}/{phase.deliverables.length} outputs{phase.optional ? ' · Optional for pipelines' : ''}</span></span><span className="shrink-0 font-mono text-[11px] text-muted">{phase.minutes} min</span>
            </button>
            {selected && <div id={`runbook-phase-${phase.key}`} className="space-y-4 border-t border-panel-border p-3 text-xs leading-relaxed text-slate-300">
              <p>{phase.prompt}</p>
              <blockquote className="rounded-lg bg-white/[0.04] p-3"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider" style={{ color: phase.color }}>Say it</span>“{phase.say}”</blockquote>
              <section><h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">Leave with</h3><div className="space-y-1">{phase.deliverables.map(item => <label key={item} className="flex cursor-pointer items-start gap-2 rounded p-1.5 hover:bg-white/5"><input type="checkbox" checked={state.deliverables.has(`${phase.key}:${item}`)} onChange={() => onToggleDeliverable(phase, item)} className="mt-0.5 shrink-0 accent-emerald-400" /><span>{item}</span></label>)}</div></section>
              {phase.key === 'requirements' && <details className="rounded-lg border border-panel-border p-2"><summary className="cursor-pointer font-medium text-blue-300">Non-functional sweep</summary><dl className="mt-2 space-y-2">{runbook.nfr.map(([label, text]) => <div key={label}><dt className="font-medium text-slate-100">{label}</dt><dd className="text-muted">{text}</dd></div>)}</dl></details>}
              {phase.key === 'deep-dive' && <section><h3 className="mb-2 text-[10px] uppercase text-muted">Repeat for each dive</h3><ol className="space-y-1">{runbook.diveSteps.map(([label, text], i) => <li key={label}><span className="text-violet-300">{i + 1}. {label}</span> · {text}</li>)}</ol><details className="mt-3"><summary className="cursor-pointer text-accent">Choose a dive from your requirements</summary><dl className="mt-2 space-y-3">{runbook.diveMenu.map(([label, text]) => <div key={label}><dt className="font-medium text-slate-100">{label}</dt><dd className="mt-1 text-muted">{text}</dd></div>)}</dl></details></section>}
              {phase.key === 'scale' && <button className={cn(button, 'text-accent')} onClick={() => setTab('scale')}>Open scale calculator →</button>}
              <section><h3 className="mb-1 text-[10px] uppercase tracking-wider text-muted">Ask yourself</h3><ul className="list-disc space-y-1 pl-4">{phase.ask.map(item => <li key={item}>{item}</li>)}</ul></section>
              <section className="rounded-lg border border-amber-400/15 bg-amber-400/5 p-3"><h3 className="mb-1 text-[10px] uppercase tracking-wider text-amber-300">Watch out</h3><ul className="list-disc space-y-1 pl-4">{phase.avoid.map(item => <li key={item}>{item}</li>)}</ul></section>
              <div className="flex flex-wrap gap-1">{phase.refs.map(id => <button key={id} onClick={() => openReference(id)} className={cn(button, 'text-accent')}>{runbook.cards.find(card => card.id === id)?.title ?? id} ↗</button>)}</div>
            </div>}
          </li>;
        })}</ol>
      </>}
      {tab === 'playbook' && <div className="space-y-3">
        <p className="text-[11px] text-muted">Reference material from your runbook. Hardware figures are illustrative estimates; validate them against the workload.</p>
        {reference && <button className={cn(button, 'text-accent')} onClick={() => setReference(null)}>← All references</button>}
        {runbook.cards.filter(card => !reference || card.id === reference).map(card => <details key={`${reference}:${card.id}`} open={reference === card.id || undefined} className="rounded-xl border border-panel-border p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-100">{card.title}<span className="mt-1 block text-[11px] font-normal text-muted">{card.kicker}</span></summary><div className="mt-3 overflow-x-auto text-xs leading-relaxed text-slate-300 [&_p]:my-2 [&_h5]:mt-4 [&_h5]:font-semibold [&_ul]:list-disc [&_ul]:pl-4 [&_li]:my-1 [&_table]:min-w-full [&_td]:border-b [&_td]:border-panel-border [&_td]:p-2 [&_th]:p-2 [&_th]:text-left [&_code]:font-mono [&_code]:text-accent" dangerouslySetInnerHTML={{ __html: card.html }} /></details>)}
        <details className="rounded-xl border border-panel-border p-3"><summary className="cursor-pointer text-xs text-muted">Runbook sources</summary><ul className="mt-2 space-y-2 text-xs">{runbook.sources.map(([label, href]) => <li key={href}><a href={href} target="_blank" rel="noreferrer" className="text-accent underline">{label} ↗</a></li>)}</ul></details>
      </div>}
      {tab === 'scale' && <DesignScaleGate />}
    </div>
  </div>;
}
