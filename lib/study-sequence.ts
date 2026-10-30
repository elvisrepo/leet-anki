import type { StudyResource } from './study';

export function studyMaterials(resources: StudyResource[], topicId: string | null) {
  return resources.filter(item => item.kind !== 'topic' && !item.deletedAt && (item.topicId ?? null) === topicId)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id.localeCompare(b.id));
}
export function studyResumeHref(id: string) { return `/study/${encodeURIComponent(id)}?resume=1`; }
export interface StudyResumeSummary { resourceId: string; hasOpened: boolean; updatedAt: string; lastPage: number; lastSeconds: number; unitTitle: string }
export function continueStudy(materials: StudyResource[], targets: StudyResumeSummary[]) {
  if (!materials.length) return null;
  const unfinished = materials.filter(item => !item.completed), pool = unfinished.length ? unfinished : materials;
  const opened = targets.filter(target => target.hasOpened && pool.some(item => item.id === target.resourceId))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.resourceId.localeCompare(b.resourceId))[0];
  const material = (opened ? pool.find(item => item.id === opened.resourceId) : undefined) ?? pool[0];
  const target = targets.find(item => item.resourceId === material.id);
  const detail = material.kind === 'pdf' ? `Page ${target?.lastPage || 1}` : material.kind === 'youtube' ? `${Math.floor((target?.lastSeconds || 0) / 60)}:${String((target?.lastSeconds || 0) % 60).padStart(2, '0')}` : target?.unitTitle || 'Open material';
  return { material, href: studyResumeHref(material.id), label: !unfinished.length ? 'Revisit' : opened ? 'Continue' : 'Start', detail };
}
export function placeMaterial(order: string[], id: string, target: string, edge: 'before' | 'after') {
  if (!order.includes(id) || !order.includes(target)) throw new Error('Choose materials from the same topic.');
  if (id === target) return order;
  const next = order.filter(item => item !== id), index = next.indexOf(target);
  next.splice(index + (edge === 'after' ? 1 : 0), 0, id); return next;
}
