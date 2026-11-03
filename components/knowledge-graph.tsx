'use client';
import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Background, Controls, MarkerType, ReactFlow, type Node } from '@xyflow/react';
import { forceCenter, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force';
import { graphTopologyKey, knowledgeEdges } from '@/lib/knowledge-graph';
import type { KnowledgeDocument } from '@/lib/knowledge';
import '@xyflow/react/dist/style.css';

const colors = { note: '#8b7cf7', journal: '#38bdf8', solution: '#34d399', 'problem-note': '#2dd4bf', problem: '#fbbf24', study: '#fb923c' };
export default function KnowledgeGraph({ documents, focus, compact = false }: { documents: KnowledgeDocument[]; focus?: string; compact?: boolean }) {
  const router = useRouter();
  const topology = graphTopologyKey(documents);
  const positions = useMemo(() => {
    const { ids, pairs } = JSON.parse(topology) as { ids: string[]; pairs: [string, string][] };
    const points: (SimulationNodeDatum & { id: string })[] = ids.map((id) => ({ id }));
    const simulation = forceSimulation(points).force('charge', forceManyBody().strength(-600))
      .force('link', forceLink<SimulationNodeDatum & { id: string }, { source: string; target: string }>(pairs.map(([source, target]) => ({ source, target }))).id((point) => point.id).distance(180))
      .force('center', forceCenter(0, 0)).stop();
    simulation.tick(180);
    return new Map(points.map((point) => [point.id, { x: point.x ?? 0, y: point.y ?? 0 }]));
  }, [topology]);
  const { nodes, edges } = useMemo(() => {
    const links = knowledgeEdges(documents);
    const nodes: Node[] = documents.map((doc) => ({ id: doc.id, position: positions.get(doc.id)!, data: { label: doc.title }, style: { background: '#12151d', color: '#e6e9ef', border: `${doc.id === focus ? 3 : 1}px solid ${colors[doc.kind]}`, borderRadius: 10, fontSize: 11, width: 150 }, ariaLabel: `${doc.kind}: ${doc.title}` }));
    return { nodes, edges: links.map((link) => ({ ...link, ariaLabel: `${documents.find((doc) => doc.id === link.source)?.title} ${link.bidirectional ? 'and' : 'links to'} ${documents.find((doc) => doc.id === link.target)?.title}${link.bidirectional ? ' link to each other' : ''}`, markerEnd: { type: MarkerType.ArrowClosed, color: '#77718e' }, markerStart: link.bidirectional ? { type: MarkerType.ArrowClosed, color: '#77718e' } : undefined, style: { stroke: '#77718e' } })) };
  }, [documents, focus, positions]);
  return <div data-testid="knowledge-graph" className={`relative w-full overflow-hidden rounded-xl border border-panel-border bg-[#0b0d12] ${compact ? 'h-[min(50dvh,420px)] min-h-72' : 'h-[65dvh] min-h-96'}`}>
    <ReactFlow key={topology} nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.2 }} minZoom={0.08} maxZoom={2} nodesConnectable={false} nodesDraggable={false} onNodeClick={(_event, node) => { const doc = documents.find((item) => item.id === node.id); if (doc) router.push(doc.href); }} colorMode="dark"><Background /><Controls showInteractive={false} /></ReactFlow>
    {!documents.length && <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">No documents match these filters.</p>}
  </div>;
}
