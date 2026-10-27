'use client';

import { useEffect, useRef, useState } from 'react';
import { GuideText } from './interview-guide-text';
import guide from '@/lib/reference/interview-techniques.json';

/** Complete MIT-licensed sections, bundled locally without a remote iframe. */
export function InterviewTechniques() {
  const [index, setIndex] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const technique = guide.techniques[index];
  const overview = index === -1;
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }); }, [index]);
  return <div data-testid="techniques-pane" className="flex h-full min-h-0 min-w-0 flex-col">
    <header className="flex shrink-0 items-center gap-2 border-b border-panel-border px-4 py-3">
      <h2 className="min-w-0 flex-1 text-sm font-semibold text-white">Coding interview techniques</h2>
      <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent">{overview ? 'Guide' : `${index + 1}/${guide.techniques.length}`}</span>
    </header>
    <div className="flex shrink-0 items-center gap-2 border-b border-panel-border px-4 py-2">
      <label htmlFor="interview-technique" className="shrink-0 text-[10px] font-semibold text-muted uppercase">Technique</label>
      <select id="interview-technique" value={index} onChange={(event) => setIndex(Number(event.target.value))} className="min-w-0 flex-1 truncate rounded-md border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-accent">
        <option value={-1}>Overview &amp; guidance</option>
        {guide.groups.map((group, groupIndex) => <optgroup key={group.title} label={group.title}>{guide.techniques.map((item, itemIndex) => item.group === groupIndex ? <option key={item.anchor} value={itemIndex}>{item.title}</option> : null)}</optgroup>)}
      </select>
    </div>
    <div ref={scroll} data-testid="techniques-content" className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
      <article>
        {overview ? <><h3 className="mb-4 text-lg leading-snug font-semibold text-white">{guide.title}</h3><GuideText sourceUrl={guide.sourceUrl}>{guide.overview}</GuideText>{guide.groups.map((group) => group.intro && <section key={group.title} className="mt-5"><h4 className="mb-2 text-sm font-semibold text-white">{group.title}</h4><GuideText sourceUrl={guide.sourceUrl}>{group.intro}</GuideText></section>)}</> : <>
          <p className="text-[10px] font-semibold tracking-wide text-accent uppercase">{guide.groups[technique.group].title}</p>
          <h3 data-testid="technique-title" className="mt-1 mb-4 text-lg leading-snug font-semibold text-white">{technique.title}</h3>
          <GuideText sourceUrl={guide.sourceUrl}>{technique.body}</GuideText>
        </>}
      </article>
      <details className="mt-6 border-t border-panel-border pt-3 text-[10px] text-muted">
        <summary className="cursor-pointer">Attribution &amp; license · Yangshun Tay · MIT</summary>
        <p className="mt-2 leading-relaxed">Complete technique text from <a className="text-accent underline" href={guide.sourceUrl} target="_blank" rel="noreferrer">Tech Interview Handbook</a>. <a className="text-accent underline" href={`https://github.com/yangshun/tech-interview-handbook/blob/${guide.revision}/apps/website/contents/coding-interview-techniques.md`} target="_blank" rel="noreferrer">Source revision ↗</a></p>
        <pre className="mt-2 whitespace-pre-wrap break-words font-sans leading-relaxed">{guide.license}</pre>
      </details>
    </div>
    <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-panel-border px-4 py-2.5">
      <a href={`${guide.sourceUrl}${overview ? '' : '#' + technique.anchor}`} target="_blank" rel="noreferrer" className="min-w-0 truncate text-[10px] text-muted hover:text-accent">Tech Interview Handbook ↗</a>
      <div className="flex shrink-0 gap-1.5">
        <button type="button" disabled={index <= 0} onClick={() => setIndex((value) => value - 1)} className="rounded-md border border-panel-border px-2.5 py-1.5 text-[11px] text-slate-300 disabled:opacity-40">Back</button>
        <button type="button" onClick={() => setIndex((value) => value === guide.techniques.length - 1 ? 0 : value + 1)} className="rounded-md bg-accent px-3 py-1.5 text-[11px] font-semibold text-white">{index === guide.techniques.length - 1 ? 'Restart' : 'Next'}</button>
      </div>
    </footer>
  </div>;
}
