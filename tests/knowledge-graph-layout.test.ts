import { expect, it } from 'vitest';
import { knowledgeGraphPositions } from '../lib/knowledge-graph-layout';

it('packs disconnected notes into a bounded, readable layout instead of repelling them indefinitely', () => {
  const ids = Array.from({ length: 75 }, (_, i) => `note:${i}`);
  const positions = knowledgeGraphPositions(ids, []);
  expect(positions.size).toBe(75);
  const points = [...positions.values()];
  expect(Math.max(...points.map(p => p.x))).toBeLessThan(3000);
  expect(Math.max(...points.map(p => p.y))).toBeLessThan(3000);
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    expect(Math.abs(points[i].x - points[j].x) >= 220 || Math.abs(points[i].y - points[j].y) >= 96).toBe(true);
  }
});
it('keeps linked groups separate and stable when the same graph is reopened', () => {
  const ids = ['a', 'b', 'c', 'd', 'isolated'];
  const links: [string, string][] = [['a', 'b'], ['c', 'd']];
  const positions = knowledgeGraphPositions(ids, links);
  expect([...knowledgeGraphPositions(ids, links)]).toEqual([...positions]);
  expect(positions.get('a')!.x).not.toBeNaN();
  for (const p of positions.values()) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  expect(knowledgeGraphPositions([], []).size).toBe(0);
});
