'use client';

import { useLayoutEffect, useRef } from 'react';
import reference from '@/lib/reference/interview-cheatsheets.json';
import { CHEATSHEET_LABELS, type CheatsheetId, type CheatsheetTarget } from '@/lib/interview-cheatsheets';
import { GuideText } from './interview-guide-text';
import { cn } from '@/lib/cn';

export interface CheatsheetSelection extends CheatsheetTarget { request: number }
export function InterviewCheatsheets({ related, selection, onSelect }: {
  related: CheatsheetTarget[];
  selection: CheatsheetSelection;
  onSelect: (target: CheatsheetTarget) => void;
}) {
  const guide = reference.guides.find((item) => item.id === selection.guideId) ?? reference.guides[0];
  const scroll = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const sectionNodes = useRef(new Map<string, HTMLElement>());
  const jump = (anchor: string) => {
    const node = sectionNodes.current.get(anchor), container = scroll.current;
    if (node && container) container.scrollTop += (node.getBoundingClientRect().top - container.getBoundingClientRect().top) / (Number(getComputedStyle(container.closest('[role="tabpanel"]') ?? container).zoom) || 1);
  };
  useLayoutEffect(() => {
    if (selection.section) jump(selection.section);
    else if (scroll.current) scroll.current.scrollTop = positions.current.get(guide.id) ?? 0;
  }, [selection, guide.id]);
  return <div data-testid="cheatsheets-pane" className="flex h-full min-h-0 min-w-0 flex-col">
    <div className="shrink-0 space-y-2 border-b border-panel-border px-4 py-3">
      <div className="flex flex-wrap items-center gap-1.5"><span className="text-[10px] font-semibold uppercase text-muted">Related</span>
        {related.length ? related.map((target) => <button key={target.guideId} type="button" onClick={() => onSelect(target)} aria-pressed={guide.id === target.guideId} className={cn('rounded-full border px-2.5 py-1 text-[11px]', guide.id === target.guideId ? 'border-accent/50 bg-accent/15 text-accent' : 'border-panel-border text-slate-300 hover:border-accent')}>{CHEATSHEET_LABELS[target.guideId]}</button>) : <span className="text-xs text-muted">Choose a guide below.</span>}
      </div>
      <div className="flex min-w-0 items-center gap-2"><label htmlFor="interview-cheatsheet" className="shrink-0 text-[10px] font-semibold uppercase text-muted">All guides</label>
        <select id="interview-cheatsheet" value={guide.id} onChange={(event) => onSelect({ guideId: event.target.value as CheatsheetId })} className="min-w-0 flex-1 rounded-md border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-accent">
          {reference.guides.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
      <select aria-label="Jump to cheatsheet section" value="" onChange={(event) => jump(event.target.value)} className="w-full min-w-0 rounded-md border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-300 outline-none focus:border-accent"><option value="" disabled>Jump to section…</option>{guide.sections.map((section) => <option key={section.anchor} value={section.anchor}>{section.level === 3 ? '↳ ' : ''}{section.title}</option>)}</select>
    </div>
    <div ref={scroll} data-testid="cheatsheets-content" onScroll={(event) => positions.current.set(guide.id, event.currentTarget.scrollTop)} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
      <h2 className="mb-4 text-lg font-semibold leading-snug text-white">{guide.title}</h2>
      {guide.sections.map((section) => <section key={`${guide.id}:${section.anchor}`} ref={(node) => { if (node) sectionNodes.current.set(section.anchor, node); else sectionNodes.current.delete(section.anchor); }} data-cheatsheet-section={section.anchor} className="mb-5 scroll-mt-4">
        {section.level === 2 ? <h3 className="mb-2 text-sm font-semibold text-white">{section.title}</h3> : <h4 className="mb-2 text-xs font-semibold text-white">{section.title}</h4>}
        <GuideText sourceUrl={guide.sourceUrl}>{section.body}</GuideText>
      </section>)}
      <details className="mt-6 border-t border-panel-border pt-3 text-[10px] text-muted"><summary className="cursor-pointer">Attribution &amp; license · Yangshun Tay · MIT</summary><p className="mt-2">From Tech Interview Handbook. <a className="text-accent underline" target="_blank" rel="noreferrer" href={`https://github.com/yangshun/tech-interview-handbook/blob/${reference.revision}/apps/website/contents/algorithms/${guide.id}.md`}>Source revision ↗</a></p><pre className="mt-2 whitespace-pre-wrap break-words font-sans leading-relaxed">{reference.license}</pre></details>
    </div>
    <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-panel-border px-4 py-2.5"><span className="text-[10px] text-muted">Tech Interview Handbook</span><a href={guide.sourceUrl} target="_blank" rel="noreferrer" className="text-[11px] text-accent hover:underline">Open original ↗</a></footer>
  </div>;
}
