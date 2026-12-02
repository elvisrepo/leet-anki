'use client';
import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { dropStudyMaterial, moveStudyMaterial, setStudyMaterialCompleted } from '@/app/study/actions';
import { studyMaterials, studyResumeHref } from '@/lib/study-sequence';
import { orderedStudyUnits, studyHref, STUDY_KIND_LABELS, type StudyResource, type StudyUnitSummary } from '@/lib/study';

export function StudyContents({ resources, topic, resource, units, currentUnitId, navigate, onError, onAdd, onSection }: { resources: StudyResource[]; topic?: StudyResource; resource?: StudyResource; units: StudyUnitSummary[]; currentUnitId?: string; navigate: (href: string) => Promise<void>; onError: (error: string) => void; onAdd: () => void; onSection: () => void }) {
  const router = useRouter(), [query, setQuery] = useState(''), [pending, run] = useTransition();
  const materials = studyMaterials(resources, topic?.id ?? null);
  const dragged = useRef<{ id: string; order: string[] } | null>(null);
  const [dragId, setDragId] = useState(''), [drop, setDrop] = useState<{ id: string; edge: 'before' | 'after' } | null>(null), [announcement, setAnnouncement] = useState('');
  const matching = materials.filter((item) => `${item.title} ${units.filter((unit) => unit.resourceId === item.id).map((unit) => unit.title).join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const follow = (event: React.MouseEvent, href: string) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); void navigate(href); } };
  const mutate = (action: () => Promise<{ ok: boolean; error?: string }>, reorder = false) => run(async () => {
    try { const result = await action(); if (!result.ok) { onError(result.error ?? 'Could not update material'); if (reorder) router.refresh(); } else { if (reorder) setAnnouncement('Material order saved.'); router.refresh(); } }
    catch { onError('Could not save the change. Try again.'); }
  });
  const edgeAt = (event: React.DragEvent<HTMLElement>): 'before' | 'after' => { const rect = (event.currentTarget.querySelector('summary') ?? event.currentTarget).getBoundingClientRect(); return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'; };
  const clearDrag = () => { dragged.current = null; setDragId(''); setDrop(null); };
  return <>
    <Link href="/study" onClick={(event) => follow(event, '/study')} className="text-xs text-accent">← All study topics</Link>
    <div><h2 className="mt-2 text-sm font-semibold text-white">{topic?.title ?? 'Unfiled materials'}</h2>{topic?.description && <p className="mt-1 text-xs text-muted">{topic.description}</p>}<p className="mt-1 text-[11px] text-muted">{materials.filter((item) => item.completed).length}/{materials.length} materials completed</p></div>
    {topic && <Link href={`/study/${topic.id}`} onClick={(event) => follow(event, `/study/${topic.id}`)} aria-current={resource?.id === topic.id ? 'page' : undefined} className={`block rounded-lg px-2 py-2 text-xs ${resource?.id === topic.id ? 'bg-accent/15 text-accent' : 'text-slate-200 hover:bg-white/5'}`}>Topic notes</Link>}
    <input aria-label="Search topic contents" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a material or chapter…" className="w-full rounded-lg border border-panel-border bg-transparent p-2 text-xs" />
    <p role="status" className="text-[10px] text-muted">{pending ? 'Saving…' : query.trim() ? 'Clear search to reorder materials.' : announcement || 'Drag ⠿ to reorder · or use the ↑ ↓ controls.'}</p>
    <nav aria-label="Materials table of contents" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain">
      {matching.map((item) => <details key={item.id} data-study-material={item.id} open={item.id === resource?.id}
        onDragOver={event => { if (!dragged.current || pending || query.trim() || dragged.current.id === item.id) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop({ id: item.id, edge: edgeAt(event) }); }}
        onDrop={event => { const source = dragged.current; if (!source || pending || query.trim()) return; event.preventDefault(); const edge = edgeAt(event); clearDrag(); if (source.id !== item.id) mutate(() => dropStudyMaterial({ id: source.id, target: item.id, edge, expectedOrder: source.order }), true); }}
        className={`rounded-lg border ${dragId === item.id ? 'opacity-50' : ''} ${drop?.id === item.id ? drop.edge === 'before' ? 'border-t-2 border-t-accent' : 'border-b-2 border-b-accent' : ''} ${item.id === resource?.id ? 'border-accent/40 bg-accent/5' : 'border-panel-border'}`}>
        <summary className="flex cursor-pointer items-start gap-1 p-2"><button type="button" draggable={!pending && !query.trim()} disabled={pending || Boolean(query.trim())} data-study-drag={item.id} data-dragging={dragId === item.id} aria-label={`Reorder ${item.title}; drag or use Alt+Arrow up/down`} title="Drag to reorder · Alt+↑ / Alt+↓" className="shrink-0 cursor-grab px-1 text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30" onClick={event => { event.preventDefault(); event.stopPropagation(); }} onDragStart={event => { event.stopPropagation(); dragged.current = { id: item.id, order: materials.map(row => row.id) }; setDragId(item.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-study-material', item.id); }} onDragEnd={clearDrag} onKeyDown={event => { if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return; event.preventDefault(); mutate(() => moveStudyMaterial(item.id, event.key === 'ArrowUp' ? -1 : 1), true); }}>⠿</button><span aria-hidden="true" className="text-muted">▸</span><Link href={studyResumeHref(item.id)} onClick={(event) => follow(event, studyResumeHref(item.id))} className="min-w-0 flex-1 text-xs"><span className="block break-words font-medium">{item.completed ? '✓ ' : ''}{item.title}</span><span className="mt-1 block text-[10px] text-muted">{STUDY_KIND_LABELS[item.kind]}</span></Link></summary>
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
