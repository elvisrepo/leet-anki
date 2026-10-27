'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { moveStudyMaterial, setStudyMaterialCompleted } from '@/app/study/actions';
import { orderedStudyUnits, studyHref, STUDY_KIND_LABELS, type StudyResource, type StudyUnitSummary } from '@/lib/study';

export function StudyContents({ resources, topic, resource, units, currentUnitId, navigate, onError, onAdd, onSection }: { resources: StudyResource[]; topic?: StudyResource; resource?: StudyResource; units: StudyUnitSummary[]; currentUnitId?: string; navigate: (href: string) => Promise<void>; onError: (error: string) => void; onAdd: () => void; onSection: () => void }) {
  const router = useRouter(), [query, setQuery] = useState(''), [pending, run] = useTransition();
  const materials = resources.filter((item) => item.kind !== 'topic' && (topic ? item.topicId === topic.id : !item.topicId)).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id.localeCompare(b.id));
  const matching = materials.filter((item) => `${item.title} ${units.filter((unit) => unit.resourceId === item.id).map((unit) => unit.title).join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const follow = (event: React.MouseEvent, href: string) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); void navigate(href); } };
  const mutate = (action: () => Promise<{ ok: boolean; error?: string }>) => run(async () => { const result = await action(); if (!result.ok) onError(result.error ?? 'Could not update material'); else router.refresh(); });
  return <>
    <Link href="/study" onClick={(event) => follow(event, '/study')} className="text-xs text-accent">← All study topics</Link>
    <div><h2 className="mt-2 text-sm font-semibold text-white">{topic?.title ?? 'Unfiled materials'}</h2><p className="mt-1 text-[11px] text-muted">{materials.filter((item) => item.completed).length}/{materials.length} materials completed</p></div>
    {topic && <Link href={`/study/${topic.id}`} onClick={(event) => follow(event, `/study/${topic.id}`)} aria-current={resource?.id === topic.id ? 'page' : undefined} className={`block rounded-lg px-2 py-2 text-xs ${resource?.id === topic.id ? 'bg-accent/15 text-accent' : 'text-slate-200 hover:bg-white/5'}`}>Topic notes</Link>}
    <input aria-label="Search topic contents" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a material or chapter…" className="w-full rounded-lg border border-panel-border bg-transparent p-2 text-xs" />
    <nav aria-label="Materials table of contents" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain">
      {matching.map((item) => <details key={item.id} open={item.id === resource?.id} className={`rounded-lg border ${item.id === resource?.id ? 'border-accent/40 bg-accent/5' : 'border-panel-border'}`}>
        <summary className="flex cursor-pointer items-start gap-2 p-2"><span aria-hidden="true" className="text-muted">▸</span><Link href={`/study/${item.id}`} onClick={(event) => follow(event, `/study/${item.id}`)} className="min-w-0 flex-1 text-xs"><span className="block break-words font-medium">{item.completed ? '✓ ' : ''}{item.title}</span><span className="mt-1 block text-[10px] text-muted">{STUDY_KIND_LABELS[item.kind]}</span></Link></summary>
        <div className="space-y-1 border-t border-panel-border p-2">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[10px] text-muted"><label className="mr-auto flex items-center gap-1"><input type="checkbox" checked={item.completed ?? false} disabled={pending} onChange={(event) => mutate(() => setStudyMaterialCompleted(item.id, event.target.checked))} />Completed</label><button type="button" aria-label={`Move ${item.title} up`} disabled={pending || materials[0]?.id === item.id} onClick={() => mutate(() => moveStudyMaterial(item.id, -1))} className="disabled:opacity-30">↑</button><button type="button" aria-label={`Move ${item.title} down`} disabled={pending || materials.at(-1)?.id === item.id} onClick={() => mutate(() => moveStudyMaterial(item.id, 1))} className="disabled:opacity-30">↓</button></div>
          {orderedStudyUnits(units.filter((unit) => unit.resourceId === item.id)).map(({ unit, depth }) => <Link key={unit.id} href={studyHref(item.id, unit.id)} onClick={(event) => follow(event, studyHref(item.id, unit.id))} aria-current={unit.id === currentUnitId ? 'page' : undefined} style={{ paddingLeft: 6 + Math.min(depth, 8) * 10 }} className={`block break-words rounded py-1.5 text-[11px] ${unit.id === currentUnitId ? 'bg-accent/10 text-accent' : 'text-muted hover:text-white'}`}>{unit.completed ? '✓ ' : ''}{unit.title}{unit.pageStart ? ` · p.${unit.pageStart}` : ''}</Link>)}
          {item.id === resource?.id && <button type="button" onClick={onSection} className="py-2 text-[11px] text-accent">+ Chapter / section</button>}
        </div>
      </details>)}
      {!matching.length && <p className="py-3 text-xs leading-relaxed text-muted">{query ? 'No matching contents.' : 'Add your first PDF, video, document, or course link.'}</p>}
    </nav>
    <button type="button" onClick={onAdd} className="w-full rounded-lg border border-accent/40 py-2 text-xs text-accent">+ Add material{topic ? ' to topic' : ''}</button>
  </>;
}
