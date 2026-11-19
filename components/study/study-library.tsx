'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AddMaterial } from './add-material';
import { CreateStudyTopic } from './create-topic';
import { StudyKindIcon, STUDY_SOURCE_LABELS } from './study-kind-icon';
import { moveMaterialToTopic } from '@/app/study/actions';
import { STUDY_KIND_LABELS, type StudyKind, type StudyResource } from '@/lib/study';
import type { getStudyResumeTargets } from '@/lib/study-queries';
import { continueStudy, studyMaterials, studyResumeHref } from '@/lib/study-sequence';
import { recentStudyTargets, sortStudyTopics, type StudyHomeStats } from '@/lib/study-home';
import styles from './study-library.module.css';

type ResumeTarget = Awaited<ReturnType<typeof getStudyResumeTargets>>[number];
function PlayIcon() { return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m10 8 5 4-5 4z" /></svg>; }
function SearchIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>; }
function SourceChip({ kind }: { kind: StudyKind }) { return <span className={styles.chip}><StudyKindIcon kind={kind} />{STUDY_SOURCE_LABELS[kind]}</span>; }
function Progress({ completed, total, label }: { completed: number; total: number; label: string }) {
  return <div className={styles.bar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(1, total)} aria-valuenow={Math.min(completed, Math.max(1, total))}><i style={{ width: `${total ? Math.min(100, completed / total * 100) : 0}%` }} /></div>;
}
function activityLabel(value: string | null, now: Date | null) {
  if (!value) return 'Not started';
  const date = new Date(value);
  if (!now) return value.slice(0, 10);
  const day = (item: Date) => Date.UTC(item.getFullYear(), item.getMonth(), item.getDate());
  const days = Math.floor((day(now) - day(date)) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? `${days} days ago` : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function ResumeCard({ target, material, topic }: { target: ResumeTarget; material: StudyResource; topic?: StudyResource }) {
  const position = material.kind === 'pdf' ? `p. ${target.lastPage}${target.pageCount ? ` of ${target.pageCount}` : ''}` : material.kind === 'youtube' ? `${Math.floor(target.lastSeconds / 60)}:${String(target.lastSeconds % 60).padStart(2, '0')}` : target.unitTitle;
  return <Link href={studyResumeHref(material.id)} className={styles.resume} data-study-resume={material.id} aria-label={`${target.hasOpened ? 'Continue' : 'Start'} ${material.title}`}>
    <div className={styles.cover}>{material.kind === 'pdf' ? <div className={styles.book} aria-hidden="true">{[70, 100, 90, 100, 55].map((width, index) => <i key={index} style={{ width: `${width}%` }} />)}</div> : material.kind === 'youtube' ? <PlayIcon /> : <StudyKindIcon kind={material.kind} />}</div>
    <div className={styles.resumeBody}><div className={styles.eyebrow}><StudyKindIcon kind={material.kind} /><span>{STUDY_SOURCE_LABELS[material.kind]} · {topic?.title ?? 'Unfiled'}</span></div><h3 className={styles.resumeTitle}>{material.title}</h3><div className={styles.position}>
      {material.kind === 'pdf' && target.pageCount ? <Progress completed={target.lastPage} total={target.pageCount} label={`Reading position for ${material.title}`} /> : <span>{target.hasOpened ? 'Resume' : 'Start'} →</span>}
      <span>{position}</span>
    </div></div>
  </Link>;
}
export function StudyLibrary({ resources, targets, stats = { summaries: [], readyCards: 0 } }: { resources: StudyResource[]; targets: ResumeTarget[]; stats?: StudyHomeStats }) {
  const router = useRouter(), [pending, run] = useTransition();
  const [adding, setAdding] = useState<{ topicId?: string } | null>(null), [editing, setEditing] = useState<StudyResource | 'new' | null>(null);
  const [query, setQuery] = useState(''), [order, setOrder] = useState('recent'), [manager, setManager] = useState<'unfiled' | 'all' | null>(null), [error, setError] = useState('');
  const [now, setNow] = useState<Date | null>(null);
  const materialList = useRef<HTMLElement>(null), more = useRef<HTMLDetailsElement>(null);
  useEffect(() => { const timer = setTimeout(() => setNow(new Date()), 0); return () => clearTimeout(timer); }, []);
  const topics = resources.filter(item => item.kind === 'topic' && !item.deletedAt), topicIds = new Set(topics.map(item => item.id));
  const materials = resources.filter(item => item.kind !== 'topic' && !item.deletedAt && (!item.topicId || topicIds.has(item.topicId)));
  const unfiled = materials.filter(item => !item.topicId), search = query.trim().toLocaleLowerCase();
  const summaries = new Map(stats.summaries.map(item => [item.id, item]));
  const topicMap = new Map(topics.map(item => [item.id, item]));
  const matchingTopics = sortStudyTopics(topics, stats.summaries, order).filter(topic => `${topic.title} ${topic.description ?? ''} ${materials.filter(item => item.topicId === topic.id).map(item => item.title).join(' ')}`.toLocaleLowerCase().includes(search));
  const matchingMaterials = materials.filter(item => `${item.title} ${STUDY_KIND_LABELS[item.kind]} ${topicMap.get(item.topicId ?? '')?.title ?? ''}`.toLocaleLowerCase().includes(search));
  const listAll = manager === 'all' || Boolean(search) && manager === null;
  const visibleMaterials = matchingMaterials.filter(item => listAll || !item.topicId);
  const resumes = recentStudyTargets(resources, targets).filter(({ material }) => !search || matchingMaterials.some(item => item.id === material.id));
  const opened = new Set(targets.filter(target => target.hasOpened).map(target => target.resourceId));
  const openManager = (scope: 'unfiled' | 'all') => { setManager(scope); if (more.current) more.current.open = false; requestAnimationFrame(() => { materialList.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); materialList.current?.focus({ preventScroll: true }); }); };
  return <div className={`page-centered ${styles.root}`} data-study-home>
    <header className={styles.header}><div><h1 className={styles.title}>Study</h1><p className={styles.subtitle}>One topic at a time: books, videos, documents and notes together.</p></div><div className={styles.actions}>
      <label className={styles.search}><SearchIcon /><input type="search" aria-label="Search study topics and materials" value={query} onChange={event => { setQuery(event.target.value); setManager(null); }} placeholder="Search topics and materials" /></label>
      <button type="button" onClick={() => setEditing('new')} className={`${styles.button} ${styles.primary}`}><span aria-hidden="true">＋</span> New topic</button>
      <details ref={more} className={styles.more}><summary aria-label="Study options">···</summary><div className={styles.menu}><button type="button" onClick={() => { setAdding({}); more.current!.open = false; }}>Add material</button><button type="button" onClick={() => openManager('all')}>Manage materials</button><Link href="/study/trash">Trash</Link></div></details>
    </div></header>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {!search && <section className={styles.section} aria-labelledby="study-continue-title"><h2 id="study-continue-title" className={styles.sectionTitle}>{resumes.some(item => item.target.hasOpened) ? 'Continue' : 'Ready to study'}</h2><div className={styles.continueGrid}>
      {resumes.map(({ target, material }) => <ResumeCard key={material.id} target={target} material={material} topic={topicMap.get(material.topicId ?? '')} />)}
      {!materials.length && <button type="button" className={styles.resume} onClick={() => setAdding({})}><div className={styles.cover}><span className={styles.plus}>＋</span></div><div><h3 className={styles.resumeTitle}>Bring your first material</h3><p className={styles.muted}>Add a PDF, video, document or course link.</p></div></button>}
      {materials.length > 0 && !resumes.length && <div className={styles.resume}><div className={styles.cover}>✓</div><div><h3 className={styles.resumeTitle}>Your materials are complete</h3><p className={styles.muted}>Revisit a topic or add something new.</p></div></div>}
      <div className={styles.recall}><span className={styles.recallNumber}>{stats.readyCards}</span><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">Recall cards ready now</h3><p className={styles.muted}>{stats.readyCards ? 'Across all your decks' : 'You’re caught up for now'}</p></div><Link href="/cards?view=study" className={`${styles.button} ${styles.primary} ${styles.small}`}>{stats.readyCards ? 'Study cards' : 'Open Cards'}</Link></div>
    </div></section>}
    <section className={styles.section} aria-labelledby="study-topics-title"><div className={styles.sectionHeader}><h2 id="study-topics-title" className={styles.sectionTitle}>Topics <span className={styles.count}>{matchingTopics.length}</span></h2><select className={styles.sort} aria-label="Sort study topics" value={order} onChange={event => setOrder(event.target.value)}><option value="recent">Last studied</option><option value="title">Title A–Z</option><option value="newest">Newest first</option></select></div>
      <div className={styles.topicGrid}>{matchingTopics.map(topic => {
        const members = studyMaterials(materials, topic.id), summary = summaries.get(topic.id), continuation = continueStudy(members, targets);
        const kinds = [...new Set(members.map(item => item.kind))];
        const sections = summary?.sections ?? 0, completed = summary?.completed ?? 0;
        return <article key={topic.id} className={styles.card} data-study-topic={topic.id}>
          <div className={styles.cardTop}><Link href={`/study/${topic.id}`}><h3 className={styles.cardTitle}>{topic.title}</h3></Link><details className={styles.more}><summary aria-label={`Options for ${topic.title}`}>···</summary><div className={styles.menu}><button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; setEditing(topic); }}>Edit topic</button><button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; setAdding({ topicId: topic.id }); }}>Add material</button><Link href={`/study/${topic.id}`}>Open topic notes</Link></div></details></div>
          <Link href={`/study/${topic.id}`} className={styles.cardBody} aria-label={`Open ${topic.title}`}><p className={styles.description}>{topic.description || (members.length ? `${members.length} ${members.length === 1 ? 'material' : 'materials'} and one shared notebook.` : 'Bring books, videos and links together around this subject.')}</p><div className={styles.chips}>{kinds.map(kind => <SourceChip key={kind} kind={kind} />)}<span className={styles.activity} title={summary?.lastActivity ?? undefined}>{activityLabel(summary?.lastActivity ?? null, now)}</span></div><div className={styles.cardBottom}><Progress completed={completed} total={sections} label={`Completed sections in ${topic.title}`} /><div className={styles.metrics}><span>{completed} of {sections} {sections === 1 ? 'section' : 'sections'}</span><span>{summary?.noteBlocks ?? 0} {summary?.noteBlocks === 1 ? 'note block' : 'note blocks'} · {summary?.cards ?? 0} {summary?.cards === 1 ? 'card' : 'cards'}</span></div></div></Link>
          {continuation && <Link href={continuation.href} aria-label={`${continuation.label} ${continuation.material.title}`} className={styles.cardContinue}><span>{continuation.material.title}</span><span>{continuation.label} →</span></Link>}
        </article>;
      })}<button type="button" className={styles.newCard} onClick={() => setEditing('new')}><span className={styles.plus}>＋</span><span className="text-sm font-semibold text-[#e8e9f1]">New topic</span><span className="max-w-[200px] text-xs">Name it, drop in a first book, video or link, and start.</span></button></div>
      {search && !matchingTopics.length && <p className={styles.muted}>No matching topics. Matching materials appear below.</p>}
    </section>
    {!search && <div className={styles.inbox}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m4 13 2-8h12l2 8v6H4zM4 13h5l1 2h4l1-2h5" /></svg><span><strong className="font-semibold text-[#e8e9f1]">Inbox</strong> · {unfiled.length ? `${unfiled.length} ${unfiled.length === 1 ? 'material is' : 'materials are'} not in a topic yet` : 'All your materials have a home'}</span><button type="button" className={`${styles.button} ${styles.ghost} ${styles.small}`} onClick={() => unfiled.length ? openManager('unfiled') : setAdding({})}>{unfiled.length ? 'File them →' : 'Add material'}</button></div>}
    {(manager || search) && <section ref={materialList} tabIndex={-1} className={styles.section} aria-labelledby="study-materials-title"><div className={styles.sectionHeader}><h2 id="study-materials-title" className={styles.sectionTitle}>{search ? 'Matching materials' : manager === 'all' ? 'All materials' : 'Inbox'} <span className={styles.count}>{visibleMaterials.length}</span></h2><div className="flex gap-1"><button type="button" className={`${styles.button} ${styles.ghost} ${styles.small}`} onClick={() => setManager(listAll ? 'unfiled' : 'all')}>{listAll ? 'Show unfiled only' : 'Show all materials'}</button>{!search && <button type="button" className={`${styles.button} ${styles.ghost} ${styles.small}`} onClick={() => setManager(null)}>Close</button>}</div></div>
      <div className={styles.materials}>{visibleMaterials.map(item => <div key={item.id} className={styles.materialRow}><StudyKindIcon kind={item.kind} /><Link href={studyResumeHref(item.id)}><h3 className="break-words font-medium">{item.title}</h3><p className={styles.muted}>{STUDY_KIND_LABELS[item.kind]} · {item.completed ? 'Completed' : opened.has(item.id) ? 'In progress' : 'Ready to start'}</p></Link><select aria-label={`Topic for ${item.title}`} disabled={pending} value={item.topicId ?? ''} onChange={event => { const topicId = event.target.value || null; run(async () => { try { const result = await moveMaterialToTopic(item.id, topicId); if (result.ok) router.refresh(); else setError(result.error); } catch { setError('Could not move the material. Try again.'); } }); }}><option value="">Unfiled</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}</select></div>)}</div>
      {!visibleMaterials.length && <div className={styles.empty}>{search ? <><p>No matching materials.</p><button type="button" className={`${styles.button} ${styles.small} mt-3`} onClick={() => setQuery('')}>Clear search</button></> : <p>No materials here. Add one, or switch to All materials to organize an existing source.</p>}</div>}
    </section>}
    {adding && <AddMaterial key={adding.topicId ?? 'unfiled'} open onClose={() => setAdding(null)} topics={[]} collections={topics} topicId={adding.topicId} />}
    {editing && <CreateStudyTopic topic={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
  </div>;
}
