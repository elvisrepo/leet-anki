import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromMarkdown } from 'mdast-util-from-markdown';
import guide from '../lib/reference/interview-techniques.json';

describe('complete licensed interview techniques reference', () => {
  it('preserves every article text node and code example in the shipped guide', () => {
    const raw = readFileSync(new URL('../lib/reference/coding-interview-techniques.md', import.meta.url), 'utf8');
    const lines = raw.split('\n');
    const end = lines.indexOf('---', 1);
    const article = lines.slice(end + 1).filter((line) => !/^\s*(<head>|<\/head>|<meta |import |<InDocAd)/.test(line)).join('\n');
    const shipped = [guide.overview, ...guide.groups.map((group) => `## ${group.title}\n\n${group.intro}`), ...guide.techniques.map((item) => `### ${item.title}\n\n${item.body}`)].join('\n\n');
    function content(markdown: string) {
      const values: string[] = [];
      const visit = (node: ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>['children'][number]) => {
        if ('value' in node && typeof node.value === 'string') values.push(node.value);
        if ('children' in node) node.children.forEach(visit);
      };
      visit(fromMarkdown(markdown));
      return values.sort();
    }
    expect(content(shipped)).toEqual(content(article));
  });
  it('includes all 11 techniques, valid source anchors, and the original MIT permission notice', () => {
    expect(guide.techniques).toHaveLength(11);
    expect(guide.groups.map((_, index) => guide.techniques.filter((item) => item.group === index).length)).toEqual([5, 4, 2]);
    expect(guide.techniques[0].title).toBe('1. Visualize the problem by drawing it out');
    expect(new Set(guide.techniques.map((item) => item.anchor)).size).toBe(11);
    for (const item of guide.techniques) { expect(item.body.length).toBeGreaterThan(100); expect(item.anchor).toMatch(/^[a-z0-9-]+$/); }
    expect(guide.license).toBe(readFileSync(new URL('../lib/reference/tech-interview-handbook-LICENSE.txt', import.meta.url), 'utf8'));
    expect(guide.license).toContain('Copyright (c) 2017-Present Yangshun Tay');
    expect(guide.license).toContain('Permission is hereby granted');
  });
});
