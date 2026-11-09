import { describe, expect, it } from 'vitest';
import { readStudyReference, studyReferenceMatch } from '../lib/study-reference';
import type { JournalBlock } from '../lib/journal';

const target = { id: 'study:unit-1', title: 'DSA · Topic notes', href: '/study/dsa?unit=unit-1', query: 'backtr' };
describe('study reference targets', () => {
  it('keeps the selected notebook and query while rejecting invalid or external targets', () => {
    expect(readStudyReference({ ...target, snippet: 'extra metadata' })).toEqual(target);
    for (const patch of [{ id: 'note:unit-1' }, { href: '//example.com/study/dsa?unit=unit-1' }, { href: '/study/dsa?unit=other' }, { href: 'http://[invalid' }, { href: '/problems/example' }, { query: 'x'.repeat(2001) }]) {
      expect(readStudyReference({ ...target, ...patch })).toBeNull();
    }
  });
  it('prefers the search result block and falls back to case-insensitive text, code, or titles', () => {
    const blocks: JournalBlock[] = [{ id: 'intro', type: 'text', text: 'Backtracking intro' }, { id: 'code', type: 'code', language: 'python', title: 'DFS', code: 'def backtrack(): pass' }];
    expect(studyReferenceMatch({ ...target, href: `${target.href}&focus=block:code` }, blocks)).toBe('code');
    expect(studyReferenceMatch({ ...target, href: `${target.href}&focus=block:removed` }, blocks)).toBe('intro');
    expect(studyReferenceMatch({ ...target, query: 'DFS' }, blocks)).toBe('code');
    expect(studyReferenceMatch({ ...target, query: 'def backtrack' }, blocks)).toBe('code');
    expect(studyReferenceMatch({ ...target, query: '' }, blocks)).toBeUndefined();
    expect(studyReferenceMatch({ ...target, query: 'missing' }, blocks)).toBeUndefined();
  });
});
