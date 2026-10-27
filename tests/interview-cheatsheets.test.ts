import { describe, expect, it } from 'vitest';
import { CHEATSHEET_LABELS, cheatsheetsForTag, relatedCheatsheets } from '../lib/interview-cheatsheets';
import reference from '../lib/reference/interview-cheatsheets.json';
import seed from '../seed/problems.json';
import { handbookUrl } from '../components/interview-guide-text';

describe('interview cheatsheets', () => {
  it('recommends both guides for the combined category without duplicating tag matches', () => {
    expect(relatedCheatsheets('Arrays & Hashing', ['array', 'hash-set', 'hash-map'])).toEqual([{ guideId: 'array' }, { guideId: 'hash-table' }]);
  });
  it('opens specific pattern sections while retaining the other related guides', () => {
    expect(relatedCheatsheets('Sliding Window', ['array', 'hash-map'])[0]).toEqual({ guideId: 'array', section: 'sliding-window' });
    expect(cheatsheetsForTag('two-pointers')[0]).toEqual({ guideId: 'array', section: 'two-pointers' });
    expect(cheatsheetsForTag('bfs')[0]).toEqual({ guideId: 'graph', section: 'breadth-first-search' });
    expect(cheatsheetsForTag('dfs')[0]).toEqual({ guideId: 'graph', section: 'depth-first-search' });
  });
  it('handles display-name punctuation and leaves unmapped topics alone', () => {
    expect(cheatsheetsForTag('Heap / Priority Queue')[0].guideId).toBe('heap');
    expect(cheatsheetsForTag('1-D Dynamic Programming')[0].guideId).toBe('dynamic-programming');
    expect(cheatsheetsForTag('Math & Geometry')).toEqual([{ guideId: 'math' }, { guideId: 'geometry' }]);
    expect(relatedCheatsheets('Unknown category', ['caching'])).toEqual([]);
    expect(relatedCheatsheets('Greedy', ['array'])).toEqual([{ guideId: 'array' }]);
  });
  it('ships all 18 guides with attribution, unique sections, and substantive content', () => {
    expect(reference.guides.map((guide) => guide.id).sort()).toEqual(Object.keys(CHEATSHEET_LABELS).sort());
    expect(reference.license).toContain('Permission is hereby granted');
    for (const guide of reference.guides) {
      expect(guide.sections.length).toBeGreaterThan(2);
      expect(new Set(guide.sections.map((section) => section.anchor)).size).toBe(guide.sections.length);
      expect(guide.sections.map((section) => section.body).join('\n').length).toBeGreaterThan(1000);
      expect(guide.sections.some((section) => section.anchor === 'introduction')).toBe(true);
    }
  });
  it('every recommendation for the existing problem catalog resolves to a real guide and section', () => {
    for (const topic of seed.topics) for (const target of cheatsheetsForTag(topic.name)) {
      expect(reference.guides.some((guide) => guide.id === target.guideId)).toBe(true);
    }
    for (const problem of seed.problems) for (const tag of problem.patternTags) for (const target of cheatsheetsForTag(tag)) {
      const guide = reference.guides.find((item) => item.id === target.guideId);
      expect(guide, tag).toBeDefined();
      if (target.section) expect(guide!.sections.some((section) => section.anchor === target.section), tag).toBe(true);
    }
  });
  it('keeps graph code fences intact and binary operators visible', () => {
    const graph = reference.guides.find((guide) => guide.id === 'graph')!;
    const dfs = graph.sections.find((section) => section.anchor === 'depth-first-search')!;
    expect(dfs.body).toContain('```py');
    const binary = reference.guides.find((guide) => guide.id === 'binary')!;
    expect(binary.sections.map((section) => section.body).join('\n')).toContain('num \\|= (1 << k)');
    expect(graph.sections.some((section) => section.title === '[1, 2, 0, 3]')).toBe(false);
  });
  it('resolves upstream relative links and anchors without breaking external links', () => {
    const source = 'https://www.techinterviewhandbook.org/algorithms/array/';
    expect(handbookUrl('./linked-list.md', source)).toBe('https://www.techinterviewhandbook.org/algorithms/linked-list/');
    expect(handbookUrl('./array.md#two-pointers', source)).toBe(source + '#two-pointers');
    expect(handbookUrl('#corner-cases', source)).toBe(source + '#corner-cases');
    expect(handbookUrl('./software-engineering-interview-guide.md', 'https://www.techinterviewhandbook.org/coding-interview-techniques/')).toBe('https://www.techinterviewhandbook.org/software-engineering-interview-guide/');
    expect(handbookUrl('https://leetcode.com/problems/two-sum/', source)).toBe('https://leetcode.com/problems/two-sum/');
    expect(handbookUrl('javascript:alert(1)', source)).toBe('');
  });
});
