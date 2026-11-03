import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force';

/** Lay out each linked group separately, then pack groups and isolated notes. */
export function knowledgeGraphPositions(ids: string[], pairs: [string, string][]) {
  const neighbors = new Map(ids.map(id => [id, new Set<string>()]));
  for (const [a, b] of pairs) { neighbors.get(a)?.add(b); neighbors.get(b)?.add(a); }
  const visited = new Set<string>();
  const groups: string[][] = [];
  for (const id of ids) {
    if (visited.has(id)) continue;
    const group: string[] = [], queue = [id]; visited.add(id);
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i]; group.push(current);
      for (const next of neighbors.get(current) ?? []) if (!visited.has(next)) { visited.add(next); queue.push(next); }
    }
    groups.push(group);
  }
  groups.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
  const tiles = groups.map(group => {
    const points: (SimulationNodeDatum & { id: string })[] = group.map(id => ({ id }));
    if (group.length > 1) {
      const members = new Set(group);
      const simulation = forceSimulation(points).force('charge', forceManyBody().strength(-350))
        .force('collision', forceCollide(135))
        .force('link', forceLink<SimulationNodeDatum & { id: string }, { source: string; target: string }>(pairs.filter(([a, b]) => members.has(a) && members.has(b)).map(([source, target]) => ({ source, target }))).id(point => point.id).distance(300))
        .force('center', forceCenter(0, 0)).stop();
      simulation.tick(180);
    } else { points[0].x = 0; points[0].y = 0; }
    const minX = Math.min(...points.map(p => p.x ?? 0)), minY = Math.min(...points.map(p => p.y ?? 0));
    return { points, minX, minY, width: Math.max(...points.map(p => p.x ?? 0)) - minX + 280, height: Math.max(...points.map(p => p.y ?? 0)) - minY + 160 };
  });
  const rowWidth = Math.max(900, Math.sqrt(tiles.reduce((sum, tile) => sum + tile.width * tile.height, 0) * 1.7));
  const positions = new Map<string, { x: number; y: number }>();
  let x = 0, y = 0, rowHeight = 0;
  for (const tile of tiles) {
    if (x && x + tile.width > rowWidth) { x = 0; y += rowHeight + 40; rowHeight = 0; }
    for (const point of tile.points) positions.set(point.id, { x: x + (point.x ?? 0) - tile.minX, y: y + (point.y ?? 0) - tile.minY });
    x += tile.width + 24; rowHeight = Math.max(rowHeight, tile.height);
  }
  return positions;
}
