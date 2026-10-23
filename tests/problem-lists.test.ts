import { describe, expect, it } from 'vitest';
import catalog from '../seed/problem-lists.json';
import data from '../seed/problems.json';
import { resolveProblemList } from '../lib/problem-lists';

it('validates the verified list memberships against canonical problems', () => {
  const canonical = new Map(data.problems.map((p) => [p.slug, p]));
  const [neetcode, blind] = catalog.lists;
  expect(neetcode.problems).toHaveLength(150);
  expect(blind.problems).toHaveLength(75);
  for (const list of catalog.lists) {
    expect(new Set(list.problems).size).toBe(list.problems.length);
    for (const slug of list.problems) {
      expect(canonical.get(slug)).toBeDefined();
      expect(canonical.get(slug)?.track ?? 'dsa').toBe('dsa');
    }
  }
  expect(blind.problems.every((slug) => neetcode.problems.includes(slug))).toBe(true);
  expect(['easy', 'medium', 'hard'].map((difficulty) =>
    blind.problems.filter((slug) => canonical.get(slug)?.difficulty === difficulty).length,
  )).toEqual([19, 49, 7]);
});

describe('list selection', () => {
  it('uses the URL before remembered selection and validates input', () => {
    expect(resolveProblemList('blind-75', 'neetcode-150')).toBe('blind-75');
    expect(resolveProblemList(undefined, 'blind-75')).toBe('blind-75');
    expect(resolveProblemList(undefined)).toBe('neetcode-150');
    expect(resolveProblemList(['blind-75', 'neetcode-150'])).toBe('blind-75');
    expect(resolveProblemList('invalid', 'blind-75')).toBe('neetcode-150');
    expect(resolveProblemList('all')).toBe('neetcode-150');
    expect(resolveProblemList('all', undefined, true)).toBe('all');
  });
});
