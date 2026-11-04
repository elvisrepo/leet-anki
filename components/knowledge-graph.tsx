'use client';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Background, Controls, MarkerType, ReactFlow, Panel, useReactFlow, getViewportForBounds, type Node } from '@xyflow/react';
import { knowledgeGraphPositions } from '@/lib/knowledge-graph-layout';
import { SEARCH_KIND_LABELS } from '@/lib/global-search';
import { graphTopologyKey, knowledgeEdges } from '@/lib/knowledge-graph';
import type { KnowledgeDocument } from '@/lib/knowledge';
import '@xyflow/react/dist/style.css';

const colors = { note: '#8b7cf7', journal: '#38bdf8', solution: '#34d399', 'problem-note': '#2dd4bf', problem: '#fbbf24', study: '#fb923c' };
export default function KnowledgeGraph({ documents, focus, compact = false, fill = false, onNavigate, beforeNavigate }: { documents: KnowledgeDocument[]; focus?: string; compact?: boolean; fill?: boolean; onNavigate?: () => void; beforeNavigate?: () => Promise<boolean> }) {
  const router = useRouter();
  const topology = graphTopologyKey(documents);
  const positions = useMemo(() => {
    const { ids, pairs } = JSON.parse(topology) as { ids: string[]; pairs: [string, string][] };
    return knowledgeGraphPositions(ids, pairs);
  }, [topology]);
  const { nodes, edges } = useMemo(() => {
    const links = knowledgeEdges(documents);
    const degrees = new Map(documents.map(doc => [doc.id, links.filter(link => link.source === doc.id || link.target === doc.id).length]));
    const nodes: Node[] = documents.map((doc) => ({ id: doc.id, position: positions.get(doc.id)!, data: { label: <div className="text-left" title={doc.title}><div className="mb-2 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wide" style={{ color: colors[doc.kind] }}><span>{SEARCH_KIND_LABELS[doc.kind]}</span><span>{degrees.get(doc.id)} links</span></div><div className="line-clamp-2 text-[13px] font-medium leading-snug">{doc.title}</div></div> }, style: { background: '#12151d', color: '#e6e9ef', border: `${doc.id === focus ? 3 : 1}px solid ${colors[doc.kind]}`, borderRadius: 12, padding: 14, boxShadow: doc.id === focus ? `0 0 0 4px ${colors[doc.kind]}25` : '0 4px 16px #0003', width: 220, height: 96 }, ariaLabel: `${doc.kind}: ${doc.title}` }));
    return { nodes, edges: links.map((link) => ({ ...link, ariaLabel: `${documents.find((doc) => doc.id === link.source)?.title} ${link.bidirectional ? 'and' : 'links to'} ${documents.find((doc) => doc.id === link.target)?.title}${link.bidirectional ? ' link to each other' : ''}`, markerEnd: { type: MarkerType.ArrowClosed, color: '#77718e' }, markerStart: link.bidirectional ? { type: MarkerType.ArrowClosed, color: '#77718e' } : undefined, style: { stroke: '#8e87aa', strokeWidth: 1.6 } })) };
  }, [documents, focus, positions]);
  return <div data-testid="knowledge-graph" className={`relative w-full overflow-hidden rounded-xl border border-panel-border bg-[#0b0d12] ${fill ? 'h-full min-h-0' : compact ? 'h-[min(50dvh,420px)] min-h-72' : 'h-[65dvh] min-h-96'}`}>
    <ReactFlow key={topology} nodes={nodes} edges={edges} minZoom={0.08} maxZoom={2} nodesConnectable={false} nodesDraggable={false} onNodeClick={async (_event, node) => { const doc = documents.find((item) => item.id === node.id); if (doc && (!beforeNavigate || await beforeNavigate())) { onNavigate?.(); router.push(doc.href); } }} colorMode="dark"><GraphViewport nodes={nodes} /><Background color="#242837" gap={24} size={1} /><Controls showInteractive={false} showFitView={false} /><Panel position="bottom-right"><div className="flex max-w-80 flex-wrap gap-x-3 gap-y-1 rounded-lg border border-panel-border bg-panel/95 px-3 py-2 text-[10px] text-muted">{[...new Set(documents.map(doc => doc.kind))].map(kind => <span key={kind} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: colors[kind] }} />{SEARCH_KIND_LABELS[kind]}</span>)}</div></Panel></ReactFlow>
    {!documents.length && <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">No documents match these filters.</p>}
  </div>;
}

/** Measure the visible canvas, including when a native dialog first opens. */
function GraphViewport({ nodes }: { nodes: Node[] }) {
  const marker = useRef<HTMLSpanElement>(null);
  const { setViewport, viewportInitialized } = useReactFlow();
  const bounds = useMemo(() => {
    if (!nodes.length) return { x: 0, y: 0, width: 1, height: 1 };
    const x = Math.min(...nodes.map(node => node.position.x)), y = Math.min(...nodes.map(node => node.position.y));
    return { x, y, width: Math.max(...nodes.map(node => node.position.x + 220)) - x, height: Math.max(...nodes.map(node => node.position.y + 96)) - y };
  }, [nodes]);
  const fit = useCallback((duration = 0) => {
    const canvas = marker.current?.closest('.react-flow');
    if (!canvas || !viewportInitialized) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (width && height) void setViewport(getViewportForBounds(bounds, width, height, 0.08, 1.1, 0.14), { duration });
  }, [bounds, setViewport, viewportInitialized]);
  useEffect(() => {
    const canvas = marker.current?.closest('.react-flow');
    if (!canvas || !viewportInitialized) return;
    let frame = 0;
    const resize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => fit()); };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas); resize();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [fit, viewportInitialized]);
  return <><span ref={marker} hidden /><Panel position="top-right"><button type="button" onClick={() => fit(250)} className="cursor-pointer rounded-lg border border-panel-border bg-panel px-3 py-2 text-xs text-accent shadow-lg">Fit graph</button></Panel></>;
}
