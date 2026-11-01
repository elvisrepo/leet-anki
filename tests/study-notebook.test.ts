import { describe, expect, it } from 'vitest';
import { blockLabel, quickStudyNote, studyNoteSources } from '../lib/study-notebook';
import type { StudyResource } from '../lib/study';
const book = { id: 'book', title: 'A [book] \\ notes', kind: 'pdf' } as StudyResource;
const video = { id: 'video', title: 'Lecture', kind: 'youtube' } as StudyResource;
describe('PDF notebook source references', () => {
  it('round-trips a quick note into a page citation without confusing Markdown in the title', () => {
    const text = quickStudyNote('  Explain replication.  ', book, 'chapter', 12, true);
    expect(text).toContain('Explain replication.\n\n');
    expect(studyNoteSources(text, [book])).toEqual([{ resourceId: 'book', unitId: 'chapter', page: 12, seconds: undefined, label: book.title, href: '/study/book?unit=chapter&page=12' }]);
    expect(quickStudyNote('  General note  ', book, 'chapter', 12, false)).toBe('General note');
  });
  it('groups only real local citations, excluding examples in code, unknown sources and external links', () => {
    const text = '[Page](/study/book?unit=chapter&page=2) [Moment](/study/video?t=64)\n\n`[not a citation](/study/book?page=3)`\n\n```md\n[example](/study/book?page=4)\n```\n\n[unknown](/study/deleted?page=1) [external](https://example.com/study/book?page=3)';
    expect(studyNoteSources(text, [book, video]).map(item => [item.resourceId, item.page, item.seconds])).toEqual([['book', 2, undefined], ['video', undefined, 64]]);
  });
  it('does not turn malformed page and time values into valid source positions', () => {
    expect(studyNoteSources('[source](/study/book?page=-1&t=abc)', [book])[0]).toMatchObject({ page: undefined, seconds: undefined });
    expect(blockLabel({ id: 'code', type: 'code', language: 'python', code: '' })).toBe('python code');
  });
});

describe('video notebook citations', () => {
  it('preserves exact playlist video and zero timestamps when adding a quick note', async () => {
    const { quickVideoNote, videoTime } = await import('../lib/study-notebook');
    const text = quickVideoNote('Messages can arrive late.', video, 'lecture', { seconds: 0, videoId: 'dQw4w9WgXcQ', duration: 876 }, true);
    expect(studyNoteSources(text, [video])[0]).toMatchObject({ resourceId: 'video', unitId: 'lecture', seconds: 0, videoId: 'dQw4w9WgXcQ' });
    expect(text).toContain('· 0:00');
    expect(quickVideoNote(' General ', video, 'lecture', { seconds: 30, videoId: 'dQw4w9WgXcQ', duration: 876 }, false)).toBe('General');
    expect(videoTime(3601)).toBe('1:00:01'); expect(videoTime(454)).toBe('7:34');
  });
});
