'use client';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { dropStudyMaterial, moveStudyMaterial, setStudyMaterialCompleted } from '@/app/study/actions';
import { studyMaterials, studyResumeHref, type StudyResumeSummary } from '@/lib/study-sequence';
import { orderedStudyUnits, studyHref, type StudyResource, type StudyUnitSummary } from '@/lib/study';
import { videoTime, type StudyVideoMarker, type StudyVideoMoment } from '@/lib/study-notebook';
import v from './video-workspace.module.css';
import { StudyKindIcon } from './study-kind-icon';
import s from './pdf-workspace.module.css';
export function PdfMaterialsRail({ resources, topic, resource, units, currentUnitId, page, targets, navigate, onError, onAdd, onSection, markers = [], moment }: {
  resources: StudyResource[]; topic?: StudyResource; resource: StudyResource; units: StudyUnitSummary[]; currentUnitId: string; page: number; targets: StudyResumeSummary[];
  navigate: (href: string) => Promise<void>; onError: (text: string) => void; onAdd: () => void; onSection: () => void; markers?: StudyVideoMarker[]; moment?: StudyVideoMoment;
}) {
  const router = useRouter(), [query, setQuery] = useState(''), [pending, run] = useTransition();
  const source = useRef<{ id: string; order: string[] } | null>(null);
  const [drop, setDrop] = useState('');
  const materials = studyMaterials(resources, topic?.id ?? null);
  const filtered = materials.filter(item => `${item.title} ${units.filter(unit => unit.resourceId === item.id).map(unit => unit.title).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  const chapters = orderedStudyUnits(units.filter(unit => unit.resourceId === resource.id)).filter(({ unit }) => unit.title.toLowerCase().includes(query.toLowerCase()) || resource.title.toLowerCase().includes(query.toLowerCase()));
  const follow = (event: React.MouseEvent, href: string) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); void navigate(href); } };
  const mutate = (action: () => Promise<{ ok: boolean; error?: string }>) => run(async () => { try { const result = await action(); if (!result.ok) onError(result.error || 'Could not update material'); router.refresh(); } catch { onError('Could not save the material change. Try again.'); } });
  return <>
    <div className={s.railTitle}><h2>Materials <span>{materials.length}</span></h2></div>
    <input className={s.railSearch} aria-label="Search topic contents" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a material or chapter…" />
    <nav className={s.materials} aria-label="Materials in this topic">{filtered.map(item => {
      const target = targets.find(target => target.resourceId === item.id), lastPage = item.id === resource.id ? page : target?.lastPage ?? 1;
      return <div key={item.id} data-study-material={item.id} aria-current={item.id === resource.id} className={s.material} style={drop === item.id ? { borderTop: '2px solid #8b7cf6' } : undefined} onDragOver={event => { if (source.current && !pending && !query) { event.preventDefault(); setDrop(item.id); } }} onDrop={event => { const dragged = source.current; if (!dragged || pending || query) return; event.preventDefault(); source.current = null; setDrop(''); if (dragged.id !== item.id) mutate(() => dropStudyMaterial({ id: dragged.id, target: item.id, edge: 'before', expectedOrder: dragged.order })); }}>
        <div className={s.materialTitle}><StudyKindIcon kind={item.kind} /><Link href={studyResumeHref(item.id)} onClick={event => follow(event, studyResumeHref(item.id))}>{item.completed ? '✓ ' : ''}{item.title}</Link><button className={s.drag} disabled={pending || Boolean(query)} draggable={!pending && !query} data-study-drag={item.id} title="Drag to reorder · Alt+↑ / Alt+↓" aria-label={`Reorder ${item.title}; drag or use Alt+Arrow up/down`} onDragStart={event => { source.current = { id: item.id, order: materials.map(row => row.id) }; event.dataTransfer.setData('application/x-study-material', item.id); event.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { source.current = null; setDrop(''); }} onKeyDown={event => { if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); mutate(() => moveStudyMaterial(item.id, event.key === 'ArrowUp' ? -1 : 1)); } }}>⠿</button></div>
        <div className={s.materialPosition}>{item.kind === 'pdf' && item.pageCount && <div className={s.bar}><i style={{ width: `${Math.min(100, lastPage / item.pageCount * 100)}%` }} /></div>}{item.kind === 'youtube' && item.id === resource.id && !!moment?.duration && <div className={s.bar}><i style={{ width: `${Math.min(100, moment.seconds / moment.duration * 100)}%` }} /></div>}<span>{item.kind === 'pdf' ? `p.${lastPage}${item.pageCount ? ` of ${item.pageCount}` : ''}` : item.kind === 'youtube' ? item.id === resource.id && moment?.duration ? `${videoTime(moment.seconds)} / ${videoTime(moment.duration)}` : `Resume ${videoTime(target?.lastSeconds ?? 0)}` : target?.unitTitle || 'Open source'}</span></div>
        {item.id === resource.id && <div className={s.materialControls}><label><input type="checkbox" checked={item.completed ?? false} disabled={pending} onChange={event => mutate(() => setStudyMaterialCompleted(item.id, event.target.checked))} /> Material completed</label><button aria-label={`Move ${item.title} up`} disabled={pending || materials[0]?.id === item.id} onClick={() => mutate(() => moveStudyMaterial(item.id, -1))}>↑</button><button aria-label={`Move ${item.title} down`} disabled={pending || materials.at(-1)?.id === item.id} onClick={() => mutate(() => moveStudyMaterial(item.id, 1))}>↓</button></div>}
      </div>;
    })}</nav>
    {resource.kind === 'youtube' && <><div className={s.railTitle}><h2>Your markers in this video</h2></div><nav className={s.contents} aria-label="Video markers">{markers.filter(marker => !marker.videoId || !moment || marker.videoId === moment.videoId).map(marker => <Link key={marker.id} href={marker.href} onClick={event => follow(event, marker.href)} className={`${s.chapter} ${v.markerLink}`} aria-current={moment && marker.seconds <= moment.seconds && moment.seconds - marker.seconds < 10 ? 'location' : undefined}><span className={v.markerTime}>{videoTime(marker.seconds)}</span><span className={v.markerLabel}>{marker.label}</span><span className="shrink-0 whitespace-nowrap text-[9px] text-muted">{marker.kind}</span></Link>)}<p className={`${s.muted} p-2`}>Markers come from timestamp links in your notes and saved recall cards.</p></nav></>}
    <div className={s.railTitle}><h2>{resource.kind === 'youtube' ? 'Lessons' : 'Contents'}</h2><span className="max-w-28 truncate text-[10px] font-normal normal-case tracking-normal" title={resource.title}>{resource.title}</span></div>
    <nav className={s.contents} aria-label="Materials table of contents">{chapters.map(({ unit, depth }) => <Link key={unit.id} href={studyHref(resource.id, unit.id, unit.pageStart ? { page: unit.pageStart } : {})} onClick={event => follow(event, studyHref(resource.id, unit.id, unit.pageStart ? { page: unit.pageStart } : {}))} aria-current={unit.id === currentUnitId ? 'page' : undefined} className={s.chapter} style={{ paddingLeft: 10 + Math.min(depth, 8) * 14 }}>{unit.completed ? '✓ ' : ''}{unit.title}{unit.pageStart ? <span className="ml-1 text-[10px] text-muted">p.{unit.pageStart}</span> : null}</Link>)}{!chapters.length && <p className={s.muted}>No matching chapters.</p>}</nav>
    <div className={s.railFooter}><button className={`${s.button} ${s.ghost}`} onClick={onSection}>＋ Chapter</button><button className={`${s.button} ${s.ghost}`} onClick={onAdd}>＋ Material</button>{topic && <Link className={`${s.button} ${s.ghost}`} href={`/study/${topic.id}`} onClick={event => follow(event, `/study/${topic.id}`)}>Topic overview →</Link>}</div>
  </>;
}
