'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AddMaterial } from './add-material';
import { CreateStudyTopic } from './create-topic';
import { moveMaterialToTopic } from '@/app/study/actions';
import { STUDY_KIND_LABELS, type StudyResource } from '@/lib/study';
import type { getStudyResumeTargets } from '@/lib/study-queries';
import { continueStudy, studyMaterials } from '@/lib/study-sequence';

type ResumeTarget = Awaited<ReturnType<typeof getStudyResumeTargets>>[number];
export function StudyLibrary({ resources, targets }: { resources: StudyResource[]; targets: ResumeTarget[] }) {
  const router = useRouter(), [pending, run] = useTransition();
  const [adding, setAdding] = useState(false), [creating, setCreating] = useState(false), [query, setQuery] = useState(''), [all, setAll] = useState(false), [error, setError] = useState('');
  const topics = resources.filter((item) => item.kind === 'topic').sort((a, b) => a.title.localeCompare(b.title));
  const topicIds = new Set(topics.map((item) => item.id));
  const materials = resources.filter((item) => item.kind !== 'topic');
  const search = query.trim().toLocaleLowerCase();
  const matchingTopics = topics.filter((topic) => `${topic.title} ${topic.description ?? ''} ${materials.filter((item) => item.topicId === topic.id).map((item) => item.title).join(' ')}`.toLocaleLowerCase().includes(search));
  const visibleMaterials = materials.filter((item) => (all || !item.topicId || !topicIds.has(item.topicId)) && `${item.title} ${STUDY_KIND_LABELS[item.kind]}`.toLocaleLowerCase().includes(search));
  const opened = new Set(targets.filter((target) => target.hasOpened).map((target) => target.resourceId));
  return <div className="mx-auto max-w-6xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight text-white">Study</h1><p className="mt-1 text-sm text-muted">One topic. Your books, videos, documents, and notes together.</p></div><div className="flex flex-wrap gap-2"><Link href="/study/trash" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted">Trash</Link><button type="button" onClick={() => setAdding(true)} className="rounded-lg border border-panel-border px-3 py-2 text-sm">+ Material</button><button type="button" onClick={() => setCreating(true)} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white">+ Study topic</button></div></header>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    <input type="search" aria-label="Search study topics and materials" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a topic or material…" className="min-h-11 w-full rounded-lg border border-panel-border bg-panel px-3 text-sm outline-none focus:border-accent" />
    <section aria-labelledby="study-topics-title" className="space-y-4"><h2 id="study-topics-title" className="text-sm font-medium">Study topics · {matchingTopics.length}</h2>
      {matchingTopics.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{matchingTopics.map((topic) => {
        const members = studyMaterials(resources, topic.id), completed = members.filter((item) => item.completed).length;
        const continuation = continueStudy(members, targets);
        const labels = [...new Set(members.map((item) => STUDY_KIND_LABELS[item.kind]))];
        return <article key={topic.id} className="flex min-w-0 flex-col rounded-xl border border-panel-border bg-panel p-5">
          <Link href={`/study/${topic.id}`} className="flex flex-1 flex-col rounded outline-none focus-visible:ring-2 focus-visible:ring-accent"><span className="text-[11px] uppercase tracking-wider text-accent">Study topic</span><h3 className="mt-3 break-words text-lg font-semibold text-white">{topic.title}</h3>{topic.description && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">{topic.description}</p>}<p className="mt-4 text-xs text-muted">{members.length} {members.length === 1 ? 'material' : 'materials'} · {completed} completed</p><p className="mt-2 text-[11px] text-muted">{labels.length ? labels.join(' · ') : 'Add books, videos, Docs, or Sheets'}</p><span className="mt-4 text-xs font-medium text-accent">Open topic →</span></Link>
          {continuation && <Link href={continuation.href} aria-label={`${continuation.label} ${continuation.material.title}`} className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-accent"><span className="min-w-0"><span className="block truncate text-xs font-medium text-white">{continuation.material.title}</span><span className="mt-0.5 block text-[10px] text-muted">{continuation.detail}</span></span><span className="shrink-0 text-xs text-accent">{continuation.label} →</span></Link>}
        </article>;
      })}</div> : <div className="rounded-xl border border-dashed border-panel-border bg-panel p-8 text-center"><h3 className="font-semibold text-white">{search ? 'No matching topics' : 'Create a topic to connect your materials'}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">{search ? 'Try another title or material.' : 'Start with a subject, then add PDFs, videos, courses, and Google files in the order you want to study them.'}</p>{!search && <button type="button" onClick={() => setCreating(true)} className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm text-white">Create study topic</button>}</div>}
    </section>
    <section className="space-y-3" aria-labelledby="study-materials-title"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="study-materials-title" className="text-sm font-medium">{all ? 'All materials' : 'Unfiled materials'} · {visibleMaterials.length}</h2><button type="button" onClick={() => setAll(!all)} className="text-xs text-accent">{all ? 'Show unfiled only' : 'Show all materials'}</button></div>
      {visibleMaterials.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-panel-border bg-panel p-4"><Link href={`/study/${item.id}`} className="min-w-0 flex-1"><h3 className="break-words text-sm font-medium text-white">{item.title}</h3><p className="mt-1 text-xs text-muted">{STUDY_KIND_LABELS[item.kind]} · {item.completed ? 'Completed' : opened.has(item.id) ? 'In progress' : 'Ready to start'}</p></Link><select aria-label={`Topic for ${item.title}`} disabled={pending} value={item.topicId && topicIds.has(item.topicId) ? item.topicId : ''} onChange={(event) => { const topicId = event.target.value || null; run(async () => { const result = await moveMaterialToTopic(item.id, topicId); if (result.ok) router.refresh(); else setError(result.error); }); }} className="max-w-full rounded-lg border border-panel-border bg-panel p-2 text-xs"><option value="">Unfiled</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.title}</option>)}</select></div>)}
      {!visibleMaterials.length && <p className="text-xs text-muted">{all ? 'No matching materials.' : 'Materials without a topic appear here. Use Show all materials to move existing items between topics.'}</p>}
    </section>
    <AddMaterial open={adding} onClose={() => setAdding(false)} topics={[]} collections={topics} />
    {creating && <CreateStudyTopic onClose={() => setCreating(false)} />}
  </div>;
}
