'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { cn } from '@/lib/cn';
import { TOPIC_STATE_LABELS, type RoadmapData, type RoadmapNode, type TopicState } from '@/lib/roadmap';

const NODE_WIDTH = 196;
const NODE_HEIGHT = 48;

const STATE_STYLES: Record<TopicState, { border: string; bar: string; text: string }> = {
  not_started: {
    border: 'border-slate-600/70 hover:border-slate-400/80',
    bar: 'bg-slate-500',
    text: 'text-slate-400',
  },
  in_progress: {
    border: 'border-sky-500/80 hover:border-sky-400',
    bar: 'bg-sky-500',
    text: 'text-sky-300',
  },
  complete: {
    border: 'border-emerald-500/80 hover:border-emerald-400',
    bar: 'bg-emerald-500',
    text: 'text-emerald-300',
  },
};

type TopicFlowNode = Node<RoadmapNode, 'topic'>;

function TopicNode({ data, selected }: NodeProps<TopicFlowNode>) {
  const style = STATE_STYLES[data.state];
  const pct = data.total > 0 ? Math.round((data.solved / data.total) * 100) : 0;

  return (
    <div
      className={cn(
        'w-49 rounded-lg border bg-panel px-3 py-2 shadow-lg transition-colors',
        style.border,
        selected && 'ring-2 ring-accent',
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-1 !w-1 !border-0 !bg-transparent"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold text-slate-100">{data.label}</span>
        {data.overdueCount > 0 && (
          <span
            title={`${data.overdueCount} overdue`}
            className="shrink-0 rounded-full bg-orange-500/20 px-1.5 text-[10px] font-semibold text-orange-400"
          >
            {data.overdueCount}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className={cn('h-full rounded-full', style.bar)} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[10px] whitespace-nowrap text-muted tabular-nums">
          {data.solved}/{data.total}
        </span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-1 !w-1 !border-0 !bg-transparent"
      />
    </div>
  );
}

const nodeTypes = { topic: TopicNode } satisfies NodeTypes;

function TopicPanel({ node, onClose }: { node: RoadmapNode; onClose: () => void }) {
  const style = STATE_STYLES[node.state];
  return (
    <div className="absolute top-3 right-3 z-10 w-64 rounded-xl border border-panel-border bg-panel/95 p-4 shadow-xl backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{node.label}</div>
          <div className={cn('text-xs', style.text)}>{TOPIC_STATE_LABELS[node.state]}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="cursor-pointer text-muted transition-colors hover:text-white"
        >
          ×
        </button>
      </div>

      <dl className="mt-3 space-y-1.5 text-xs">
        <div className="flex justify-between">
          <dt className="text-muted">Solved</dt>
          <dd className="text-slate-200 tabular-nums">
            {node.solved}/{node.total}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Due today</dt>
          <dd className={cn('tabular-nums', node.dueCount > 0 ? 'text-sky-300' : 'text-slate-200')}>
            {node.dueCount}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Overdue</dt>
          <dd className={cn('tabular-nums', node.overdueCount > 0 ? 'text-orange-400' : 'text-slate-200')}>
            {node.overdueCount}
          </dd>
        </div>
      </dl>

      <div className="mt-3 border-t border-panel-border pt-3">
        {node.nextProblem ? (
          <>
            <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">Next up</div>
            <Link
              href={`/problems/${node.nextProblem.slug}`}
              className="mt-1 block truncate text-xs font-medium text-accent hover:underline"
            >
              {node.nextProblem.title} →
            </Link>
          </>
        ) : (
          <p className="text-xs text-emerald-300">All problems solved — keep reviewing.</p>
        )}
      </div>

      <Link
        href={`/problems?topic=${node.id}`}
        className="mt-3 block rounded-lg border border-panel-border px-3 py-1.5 text-center text-xs font-medium text-slate-200 transition-colors hover:border-slate-500"
      >
        Filter problems
      </Link>
    </div>
  );
}

export function RoadmapGraph({ roadmap }: { roadmap: RoadmapData }) {
  const [selected, setSelected] = useState<RoadmapNode | null>(null);

  const nodes = useMemo<TopicFlowNode[]>(
    () =>
      roadmap.nodes.map((n) => ({
        id: n.id,
        type: 'topic' as const,
        position: { x: n.x - NODE_WIDTH / 2, y: n.y - NODE_HEIGHT / 2 },
        data: n,
      })),
    [roadmap.nodes],
  );

  const edges = useMemo<Edge[]>(
    () =>
      roadmap.edges.map((e, i) => ({
        id: `e${i}`,
        source: e.from,
        target: e.to,
        type: 'smoothstep',
        style: { stroke: '#2c3546', strokeWidth: 1.5 },
      })),
    [roadmap.edges],
  );

  const onNodeClick = useCallback((_: React.MouseEvent, node: TopicFlowNode) => {
    setSelected(node.data);
  }, []);

  const onPaneClick = useCallback(() => setSelected(null), []);

  return (
    <div className="relative h-[480px] overflow-hidden rounded-lg border border-panel-border bg-[#0d1017] md:h-[560px]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        colorMode="dark"
        nodesDraggable={false}
        nodesConnectable={false}
        edgesFocusable={false}
        fitView
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        minZoom={0.35}
        maxZoom={1.5}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
      >
        <Background color="#1c2330" gap={28} size={1.5} />
        <Controls showInteractive={false} />
      </ReactFlow>
      {selected && <TopicPanel node={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
