'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AddMaterial } from './add-material';
import { Button } from '@/components/ui';
import { studyHref, STUDY_KIND_LABELS, type StudyKind, type StudyResource } from '@/lib/study';
import type { getStudyResumeTargets } from '@/lib/study-queries';
import { formatTimerClock } from '@/lib/solve-timer';

type ResumeTarget = Awaited<ReturnType<typeof getStudyResumeTargets>>[number];
const KIND_LABELS = STUDY_KIND_LABELS;

function MaterialIcon({ kind }: { kind: StudyKind }) {
  return <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'pdf' ? <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" /><path d="M20 17v5H6.5a2.5 2.5 0 0 1 0-5" /></> : kind === 'youtube' ? <><rect x="3" y="5" width="18" height="14" rx="4" /><path d="m10 9 5 3-5 3Z" /></> : <><path d="m10 13 4-4M8 15l-1 1a3.5 3.5 0 0 1-5-5l5-5a3.5 3.5 0 0 1 5 0M16 9l1-1a3.5 3.5 0 0 1 5 5l-5 5a3.5 3.5 0 0 1-5 0" /></>}
  </svg></span>;
}

export function StudyLibrary({ resources, targets }: { resources: StudyResource[]; targets: ResumeTarget[] }) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<StudyKind | 'all'>('all');
  const targetById = new Map(targets.map((target) => [target.resourceId, target]));
  const search = query.trim().toLocaleLowerCase();
  const materials = resources.filter((resource) => (kind === 'all' || resource.kind === kind) && `${resource.title} ${resource.topic} ${targetById.get(resource.id)?.unitTitle ?? ''}`.toLocaleLowerCase().includes(search)).sort((a, b) => {
    const recentA = targetById.get(a.id)?.updatedAt ?? a.createdAt;
    const recentB = targetById.get(b.id)?.updatedAt ?? b.createdAt;
    return Date.parse(recentB) - Date.parse(recentA) || a.title.localeCompare(b.title);
  });
  const topics = [...new Set(resources.map((resource) => resource.topic).filter(Boolean))].sort();
  return <div className="mx-auto max-w-6xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight text-white">Study</h1><p className="mt-1 text-sm text-muted">{resources.length ? 'Pick up where you left off.' : 'Your books and courses, with room for your notes.'}</p></div>
      <div className="flex flex-wrap items-center gap-2"><Link href="/study/trash" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted">Trash</Link><Button onClick={() => setAdding(true)}>+ Add material</Button></div>
    </header>

    {resources.length > 0 ? <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 space-y-1.5 text-xs text-muted"><span className="block">Search your library</span><input type="search" aria-label="Search study materials" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, topic, or chapter…" className="min-h-11 w-full rounded-lg border border-panel-border bg-panel px-3 text-sm text-slate-200 outline-none focus:border-accent" /></label>
        <label className="space-y-1.5 text-xs text-muted"><span className="block">Type</span><select aria-label="Material type" value={kind} onChange={(event) => setKind(event.target.value as StudyKind | 'all')} className="min-h-11 rounded-lg border border-panel-border bg-panel px-3 text-sm text-slate-200 outline-none focus:border-accent"><option value="all">All materials</option>{Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <section aria-labelledby="study-library-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 id="study-library-title" className="text-sm font-medium text-slate-200">{search || kind !== 'all' ? `${materials.length} matching ${materials.length === 1 ? 'material' : 'materials'}` : 'Recently studied'}</h2><span className="text-xs text-muted">{resources.length} {resources.length === 1 ? 'material' : 'materials'} in your library</span></div>
        {materials.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {materials.map((resource) => {
            const target = targetById.get(resource.id);
            const opened = target?.hasOpened ?? false;
            const href = target ? studyHref(resource.id, target.unitId) : `/study/${resource.id}`;
            const position = resource.kind === 'pdf' ? `Page ${target?.lastPage ?? 1}${resource.pageCount ? ` of ${resource.pageCount}` : ''}` : resource.kind === 'youtube' ? `Saved at ${formatTimerClock(target?.lastSeconds ?? 0)}` : resource.kind.startsWith('google_') ? 'Continue your document notes' : 'Continue your course notes';
            return <Link key={resource.id} href={href} aria-label={`${opened ? 'Resume' : 'Start'} ${resource.title}`} className="group flex min-w-0 flex-col rounded-xl border border-panel-border bg-panel p-5 transition-colors hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <div className="mb-4 flex items-center gap-3"><MaterialIcon kind={resource.kind} /><span className="text-xs text-muted">{KIND_LABELS[resource.kind]}</span></div>
              <h3 className="break-words text-base font-semibold leading-6 text-white group-hover:text-violet-200">{resource.title}</h3>
              {resource.topic && <p className="mt-1 break-words text-xs text-muted">{resource.topic}</p>}
              <div className="mt-5 flex-1 border-t border-panel-border pt-4"><p className="break-words text-sm text-slate-300">{target?.unitTitle ?? 'Material notes'}</p><p className="mt-1 text-xs text-muted">{opened ? position : 'Ready to start'}{target?.completed ? ' · Chapter completed' : ''}</p></div>
              <div className="mt-5 flex items-center justify-between gap-3"><span className="text-[11px] text-muted">Source + your notes</span><span className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white group-hover:bg-[#7a6bf0]">{opened ? 'Resume' : 'Start'} →</span></div>
            </Link>;
          })}
        </div> : <div className="rounded-xl border border-dashed border-panel-border py-12 text-center"><p className="text-sm text-slate-300">No materials match your search.</p><Button size="sm" variant="ghost" className="mt-3" onClick={() => { setQuery(''); setKind('all'); }}>Clear filters</Button></div>}
      </section>
    </> : <section className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-panel-border bg-panel px-6 py-12 text-center">
      <MaterialIcon kind="pdf" /><h2 className="mt-5 text-lg font-semibold text-white">Add your first study material</h2><p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">Upload a book PDF, add a video course, or bring in a Google Doc or Sheet. Your reading position and notes stay together.</p><Button className="mt-6" onClick={() => setAdding(true)}>Add material</Button>
    </section>}
    <AddMaterial open={adding} onClose={() => setAdding(false)} topics={topics} />
  </div>;
}
