import { describe, expect, it } from 'vitest';
import type { StudyResource } from '../lib/study';
import { recentStudyTargets, sortStudyTopics } from '../lib/study-home';
const resource = (id: string, kind: StudyResource['kind'] = 'topic', extra: Partial<StudyResource> = {}): StudyResource => ({ id, kind, title: id, topic: '', sourceUrl: null, fileName: null, byteSize: 0, pageCount: null, outlineImported: false, lastUnitId: null, createdAt: '2026-10-30T00:00:00Z', ...extra });
const target = (id: string, hasOpened = true, updatedAt = '2026-10-30T00:00:00Z') => ({ resourceId: id, hasOpened, updatedAt, lastPage: 1, lastSeconds: 0, unitTitle: 'Chapter' });
describe('Study home navigation metadata', () => {
  it('resumes recent unfinished sources, excluding completed and trashed sources or parents', () => {
    const resources = [resource('topic'), resource('trashed-topic', 'topic', { deletedAt: '2026-10-31' }), resource('a', 'pdf', { topicId: 'topic' }), resource('b', 'youtube'), resource('done', 'external', { completed: true }), resource('hidden', 'external', { topicId: 'trashed-topic' })];
    const result = recentStudyTargets(resources, [target('a'), target('b', true, '2026-10-31T00:00:00Z'), target('done'), target('hidden')]);
    expect(result.map(item => item.material.id)).toEqual(['b', 'a']);
    expect(recentStudyTargets([resource('a', 'pdf')], [target('a', false)])[0].target.hasOpened).toBe(false);
  });
  it('sorts by real activity with deterministic title/newest alternatives without mutating input', () => {
    const topics = [resource('A'), resource('B', 'topic', { createdAt: '2026-10-31T00:00:00Z' })];
    const summaries = [{ id: 'B', sections: 2, completed: 1, noteBlocks: 3, cards: 4, lastActivity: '2026-10-31T00:00:00Z' }];
    expect(sortStudyTopics(topics, summaries, 'recent').map(item => item.id)).toEqual(['B', 'A']);
    expect(sortStudyTopics(topics, summaries, 'title').map(item => item.id)).toEqual(['A', 'B']);
    expect(sortStudyTopics(topics, summaries, 'newest').map(item => item.id)).toEqual(['B', 'A']);
    expect(topics[0].id).toBe('A');
  });
});
