import type { StudyResource } from './study';
import type { StudyResumeSummary } from './study-sequence';
export interface StudyHomeSummary { id: string; sections: number; completed: number; noteBlocks: number; cards: number; lastActivity: string | null }
export interface StudyHomeStats { summaries: StudyHomeSummary[]; readyCards: number }
export function recentStudyTargets<T extends StudyResumeSummary>(resources: StudyResource[], targets: T[]) {
  const activeTopics = new Set(resources.filter(resource => resource.kind === 'topic' && !resource.deletedAt).map(resource => resource.id));
  const materials = new Map(resources.filter(resource => resource.kind !== 'topic' && !resource.deletedAt && (!resource.topicId || activeTopics.has(resource.topicId))).map(resource => [resource.id, resource]));
  const eligible = targets.filter(target => materials.has(target.resourceId) && !materials.get(target.resourceId)!.completed);
  const opened = eligible.filter(target => target.hasOpened).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (opened.length ? opened : eligible).slice(0, 2).map(target => ({ target, material: materials.get(target.resourceId)! }));
}
export function sortStudyTopics(topics: StudyResource[], summaries: StudyHomeSummary[], order: string) {
  const activity = new Map(summaries.map(item => [item.id, item.lastActivity ?? '']));
  return [...topics].sort((a, b) => {
    const comparison = order === 'title' ? a.title.localeCompare(b.title) : order === 'newest' ? b.createdAt.localeCompare(a.createdAt) : (activity.get(b.id) ?? '').localeCompare(activity.get(a.id) ?? '');
    return comparison || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  });
}
