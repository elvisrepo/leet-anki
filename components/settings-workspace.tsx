'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

const SECTIONS = [
  { id: 'study', title: 'Study', subtitle: 'Daily goals & review rhythm', path: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" /><path d="M20 17v5H6.5a2.5 2.5 0 0 1 0-5" /></> },
  { id: 'ai-insights', title: 'AI insights', subtitle: 'Connection & usage', path: <><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z" /><path d="m20 2 .6 1.4L22 4l-1.4.6L20 6l-.6-1.4L18 4l1.4-.6L20 2Z" /></> },
  { id: 'backups', title: 'Backups & data', subtitle: 'Export, import & recovery', path: <><path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5" /><path d="M5 7V4h3M19 7V4h-3" /></> },
  { id: 'desktop', title: 'Desktop app', subtitle: 'Versions & updates', path: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></> },
] as const;
function subscribe(listener: () => void) { window.addEventListener('hashchange', listener); return () => window.removeEventListener('hashchange', listener); }
function snapshot() { return window.location.hash.slice(1); }

export function SettingsWorkspace({ study, insights, backups, desktop }: { study: ReactNode; insights: ReactNode; backups: ReactNode; desktop: ReactNode }) {
  const hash = useSyncExternalStore(subscribe, snapshot, () => 'study');
  const current = SECTIONS.find((item) => item.id === hash)?.id || 'study';
  const panels = { study, 'ai-insights': insights, backups, desktop };
  return <div className="mx-auto max-w-6xl" data-testid="settings-workspace">
    <header className="mb-7 flex items-start justify-between gap-4">
      <div><p className="mb-1 text-[11px] font-medium tracking-[0.18em] text-accent uppercase">Your workspace</p><h1 className="text-3xl font-semibold tracking-tight text-white">Settings</h1><p className="mt-2 text-sm text-muted">Set your study rhythm. Keep your work safe.</p></div>
    </header>
    <div className="grid min-w-0 gap-6 lg:grid-cols-[216px_minmax(0,1fr)] lg:gap-10">
      <aside className="min-w-0">
        <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 rounded-xl border border-panel-border bg-panel p-1.5 lg:sticky lg:top-6 lg:flex lg:flex-col lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0">
          {SECTIONS.map((section) => <a key={section.id} href={`#${section.id}`} aria-current={current === section.id ? 'page' : undefined} onClick={(event) => {
            event.preventDefault(); if (window.location.hash !== `#${section.id}`) { window.history.pushState(null, '', `#${section.id}`); window.dispatchEvent(new HashChangeEvent('hashchange')); }
          }} className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-sm lg:flex-none lg:gap-3 lg:px-3.5 lg:py-3', current === section.id ? 'bg-accent/10 text-accent lg:shadow-[inset_2px_0_0_var(--accent)]' : 'text-muted hover:bg-white/[0.035] hover:text-slate-200')}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{section.path}</svg>
            <span><span className="block font-medium">{section.title}</span><span className="mt-0.5 hidden text-[11px] text-muted lg:block">{section.subtitle}</span></span>
          </a>)}
        </nav>
        <p className="mt-7 hidden px-3.5 text-xs leading-relaxed text-muted lg:block">Your settings apply across problem lists.</p>
      </aside>
      <div className="min-w-0">{SECTIONS.map((section) => <section key={section.id} id={`settings-${section.id}`} aria-label={section.title} hidden={section.id !== current} className="min-w-0">{section.id === 'desktop' && section.id !== current ? null : panels[section.id]}</section>)}</div>
    </div>
  </div>;
}
