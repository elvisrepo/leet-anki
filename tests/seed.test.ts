import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const problemsData = JSON.parse(
  readFileSync(new URL('../seed/problems.json', import.meta.url), 'utf8'),
);
const roadmap = JSON.parse(
  readFileSync(new URL('../seed/roadmap.json', import.meta.url), 'utf8'),
);

const TOPIC_COUNTS: Record<string, number> = {
  'arrays-hashing': 9,
  'two-pointers': 5,
  'sliding-window': 6,
  stack: 6,
  'binary-search': 7,
  'linked-list': 11,
  trees: 15,
  'heap-priority-queue': 7,
  backtracking: 10,
  tries: 3,
  graphs: 13,
  'advanced-graphs': 6,
  '1d-dynamic-programming': 12,
  '2d-dynamic-programming': 11,
  greedy: 8,
  intervals: 6,
  'math-geometry': 8,
  'bit-manipulation': 7,
};

const PREMIUM_SLUGS = [
  'encode-and-decode-strings',
  'walls-and-gates',
  'graph-valid-tree',
  'number-of-connected-components-in-an-undirected-graph',
  'alien-dictionary',
  'meeting-rooms',
  'meeting-rooms-ii',
];

describe('seed/problems.json', () => {
  const { topics, problems } = problemsData;

  const dsaProblems = problems.filter(
    (p: { track?: string }) => (p.track ?? 'dsa') === 'dsa',
  );
  const designProblems = problems.filter((p: { track?: string }) => p.track === 'design');

  it('has unique topic slugs: 18 NeetCode 150 topics plus system-design', () => {
    expect(topics).toHaveLength(19);
    expect(new Set(topics.map((t: { slug: string }) => t.slug)).size).toBe(19);
    const topicSlugs = new Set(topics.map((t: { slug: string }) => t.slug));
    expect([...Object.keys(TOPIC_COUNTS)].every((s) => topicSlugs.has(s))).toBe(true);
    expect(topicSlugs.has('system-design')).toBe(true);
  });

  it('has exactly 150 DSA problems with unique slugs across all tracks', () => {
    expect(dsaProblems).toHaveLength(150);
    expect(new Set(dsaProblems.map((p: { slug: string }) => p.slug)).size).toBe(150);
    expect(new Set(problems.map((p: { slug: string }) => p.slug)).size).toBe(problems.length);
  });

  it('matches the official difficulty split 28/101/21 for DSA', () => {
    const counts = { easy: 0, medium: 0, hard: 0 };
    for (const p of dsaProblems) counts[p.difficulty as keyof typeof counts]++;
    expect(counts).toEqual({ easy: 28, medium: 101, hard: 21 });
  });

  it('matches the official per-topic counts (sum = 150) for DSA', () => {
    const counts: Record<string, number> = {};
    for (const p of dsaProblems) counts[p.topic] = (counts[p.topic] ?? 0) + 1;
    expect(counts).toEqual(TOPIC_COUNTS);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(150);
  });

  it('references only known topics', () => {
    const slugs = new Set(topics.map((t: { slug: string }) => t.slug));
    for (const p of problems) expect(slugs.has(p.topic)).toBe(true);
  });

  it('has contiguous orderInTopic per topic starting at 1', () => {
    const byTopic = new Map<string, number[]>();
    for (const p of problems) {
      const arr = byTopic.get(p.topic) ?? [];
      arr.push(p.order);
      byTopic.set(p.topic, arr);
    }
    for (const orders of byTopic.values()) {
      expect([...orders].sort((a, b) => a - b)).toEqual(
        Array.from({ length: orders.length }, (_, i) => i + 1),
      );
    }
  });

  it('has valid NeetCode/LeetCode URLs for every DSA problem', () => {
    for (const p of dsaProblems) {
      expect(p.leetcodeUrl).toMatch(/^https:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/$/);
      expect(p.neetcodeUrl).toMatch(/^https:\/\/neetcode\.io\/problems\/[a-z0-9-]+\?list=neetcode150$/);
    }
  });

  it('flags exactly the 7 premium DSA problems', () => {
    const premium = dsaProblems
      .filter((p: { isPremium: boolean }) => p.isPremium)
      .map((p: { slug: string }) => p.slug)
      .sort();
    expect(premium).toEqual([...PREMIUM_SLUGS].sort());
  });

  it('gives every problem at least one pattern tag', () => {
    for (const p of problems) {
      expect(Array.isArray(p.patternTags)).toBe(true);
      expect(p.patternTags.length).toBeGreaterThan(0);
      for (const tag of p.patternTags) expect(tag).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('keeps design-track problems well formed', () => {
    expect(designProblems.length).toBeGreaterThan(0);
    for (const p of designProblems) {
      expect(p.topic).toBe('system-design');
      expect(p.isPremium).toBe(false);
      expect(p.leetcodeUrl === '' || p.leetcodeUrl.startsWith('https://')).toBe(true);
      expect(p.neetcodeUrl === '' || p.neetcodeUrl.startsWith('https://')).toBe(true);
      expect(Array.isArray(p.followUps)).toBe(true);
      expect(p.followUps.length).toBeGreaterThanOrEqual(3);
      for (const q of p.followUps) expect(q.length).toBeGreaterThan(10);
    }
  });
});

describe('seed/roadmap.json', () => {
  const dsaTopicSlugs = new Set(Object.keys(TOPIC_COUNTS));
  const nodeIds = roadmap.nodes.map((n: { id: string }) => n.id);

  it('has a node for every DSA topic and nothing else', () => {
    expect(new Set(nodeIds)).toEqual(dsaTopicSlugs);
  });

  it('has unique node ids and numeric positions', () => {
    expect(new Set(nodeIds).size).toBe(nodeIds.length);
    for (const n of roadmap.nodes) {
      expect(typeof n.x).toBe('number');
      expect(typeof n.y).toBe('number');
    }
  });

  it('edges reference valid nodes, no self-loops, no duplicates', () => {
    const seen = new Set<string>();
    for (const e of roadmap.edges) {
      expect(nodeIds).toContain(e.from);
      expect(nodeIds).toContain(e.to);
      expect(e.from).not.toBe(e.to);
      const key = `${e.from}->${e.to}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it('every topic is reachable from arrays-hashing (DAG)', () => {
    const adj = new Map<string, string[]>();
    for (const e of roadmap.edges) {
      adj.set(e.from, [...(adj.get(e.from) ?? []), e.to]);
    }
    const reachable = new Set<string>(['arrays-hashing']);
    const queue = ['arrays-hashing'];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const next of adj.get(cur) ?? []) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    expect(reachable.size).toBe(nodeIds.length);
  });
});
