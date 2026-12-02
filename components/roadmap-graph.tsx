'use client';

import { createContext, useCallback, useContext, useMemo, useState, type FocusEvent } from 'react';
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
import type { ProblemListSlug } from '@/lib/problem-lists';
import { getPrerequisitePath, TOPIC_STATE_LABELS, type RoadmapData, type RoadmapNode, type TopicState } from '@/lib/roadmap';

const NODE_WIDTH = 208;
const NODE_HEIGHT = 56;

const STATE_STYLES: Record<TopicState, { border: string; text: string }> = {
  not_started: {
    border: 'border-[#6160a4]/50',
    text: 'text-slate-400',
  },
  in_progress: {
    border: 'border-sky-400/90',
    text: 'text-sky-300',
  },
  complete: {
    border: 'border-emerald-400/90',
    text: 'text-emerald-300',
  },
};

type TopicFlowNode = Node<RoadmapNode, 'topic'>;

const PrerequisiteHighlight = createContext<{
  activeId: string;
  topicIds: ReadonlySet<string>;
} | null>(null);

function TopicNode({ data, selected }: NodeProps<TopicFlowNode>) {
  const highlight = useContext(PrerequisiteHighlight);
  const active = highlight?.activeId === data.id;
  const prerequisite = highlight?.topicIds.has(data.id);
  const style = STATE_STYLES[data.state];
  const solvedPct = data.total > 0 ? (data.solvedWithoutMastery / data.total) * 100 : 0;
  const masteredPct = data.total > 0 ? (data.mastered / data.total) * 100 : 0;
  const progressLabel = `${data.solved}/${data.total} independently solved · ${data.mastered}/${data.total} mastered`;

  return (
    <div
      className={cn(
        'relative flex h-14 w-52 items-center justify-center rounded-[10px] border bg-[#4b4a86] px-3 pb-3 text-center motion-safe:transition-[background-color,border-color,box-shadow,filter,opacity,translate] motion-safe:duration-200',
        style.border,
        !prerequisite && 'shadow-lg shadow-black/40',
        !highlight && data.total === 0 && 'opacity-40',
        selected && 'ring-2 ring-accent',
        highlight && !prerequisite && (data.total === 0 ? 'brightness-60' : 'brightness-75'),
        prerequisite && !active && 'border-cyan-300/75 bg-[#4f548f] shadow-[0_4px_12px_#0006,0_0_10px_#22d3ee32,inset_0_1px_0_#a5f3fc40]',
        active && 'motion-safe:-translate-y-0.5 border-cyan-100 bg-[#565598] bg-[linear-gradient(145deg,#5e72af,#484880_78%)] shadow-[0_7px_16px_#0008,0_0_18px_#22d3ee65,inset_0_1px_0_#cffafe80] ring-2 ring-cyan-300/70',
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-1 !w-1 !border-0 !bg-transparent"
      />
      <span className="line-clamp-2 text-sm leading-tight font-semibold text-white">
        {data.label}
      </span>
      {data.overdueCount > 0 && (
        <span
          title={`${data.overdueCount} overdue`}
          className="absolute -top-1.5 -right-1.5 rounded-full bg-orange-500 px-1.5 py-px text-[10px] font-bold text-white shadow"
        >
          {data.overdueCount}
        </span>
      )}
      <div
        role="img"
        aria-label={progressLabel}
        title={progressLabel}
        className="absolute inset-x-3 bottom-2 flex h-[5px] overflow-hidden rounded-full bg-white/25"
      >
        <div className="h-full bg-white" style={{ width: `${solvedPct}%` }} />
        <div className="h-full bg-emerald-300" style={{ width: `${masteredPct}%` }} />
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

function TopicPanel({ node, list, onClose }: { node: RoadmapNode; list: ProblemListSlug; onClose: () => void }) {
  const style = STATE_STYLES[node.state];
  return (
    <div className="absolute top-3 right-3 z-10 w-64 rounded-xl border border-panel-border bg-panel/95 p-4 shadow-xl backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{node.label}</div>
          <div className={cn('text-xs', style.text)}>{node.total === 0 ? 'Not in this list' : TOPIC_STATE_LABELS[node.state]}</div>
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
          <dt className="text-muted">Independently solved</dt>
          <dd className="text-slate-200 tabular-nums">
            {node.solved}/{node.total}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Mastered</dt>
          <dd className={cn('tabular-nums', node.mastered > 0 ? 'text-emerald-300' : 'text-slate-200')}>
            {node.mastered}/{node.total}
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
        {node.total === 0 ? (
          <p className="text-xs text-muted">No problems from this topic in the selected list.</p>
        ) : node.nextProblem ? (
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
        href={`/problems?list=${list}&topic=${node.id}`}
        className="mt-3 block rounded-lg border border-panel-border px-3 py-1.5 text-center text-xs font-medium text-slate-200 transition-colors hover:border-slate-500"
      >
        Filter problems
      </Link>
    </div>
  );
}

export function RoadmapGraph({ roadmap, list }: { roadmap: RoadmapData; list: ProblemListSlug }) {
  const [selectedId, setSelected] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const activeId = hoveredId ?? focusedId;
  const selected = roadmap.nodes.find((node) => node.id === selectedId);
  const path = useMemo(
    () => activeId ? { activeId, ...getPrerequisitePath(roadmap.edges, activeId) } : null,
    [activeId, roadmap.edges],
  );

  const nodes = useMemo<TopicFlowNode[]>(
    () =>
      roadmap.nodes.map((n) => ({
        id: n.id,
        type: 'topic',
        position: { x: n.x - NODE_WIDTH / 2, y: n.y - NODE_HEIGHT / 2 },
        data: n,
      })),
    [roadmap.nodes],
  );

  const edges = useMemo<Edge[]>(
    () =>
      roadmap.edges.map((e, i) => {
        const highlighted = path?.edgeIndexes.has(i);
        return {
          id: `e${i}`,
          source: e.from,
          target: e.to,
          type: 'default',
          className: 'motion-safe:[&_path]:transition-[stroke,stroke-width,opacity,filter] motion-safe:[&_path]:duration-200',
          style: {
            stroke: highlighted ? '#67e8f9' : '#4d5470',
            strokeWidth: highlighted ? 3 : 2,
            opacity: path && !highlighted ? 0.45 : 1,
            filter: highlighted ? 'drop-shadow(0 0 4px #22d3eead)' : 'none',
          },
        };
      }),
    [path, roadmap.edges],
  );

  const onNodeClick = useCallback((_: React.MouseEvent, node: TopicFlowNode) => {
    setSelected(node.id);
  }, []);

  const onPaneClick = useCallback(() => setSelected(null), []);

  function onFocusCapture(event: FocusEvent<HTMLDivElement>) {
    // React Flow owns the focusable wrapper and uses its own focus handler to pan.
    if (event.target.matches('.react-flow__node-topic:focus-visible')) {
      setHoveredId(null);
      setFocusedId(event.target.dataset.id ?? null);
    }
  }

  return (
    <div
      className="relative h-[560px] overflow-hidden rounded-lg border border-panel-border bg-[#0d1017] md:h-[760px]"
      onFocusCapture={onFocusCapture}
      onBlurCapture={() => setFocusedId(null)}
    >
      <PrerequisiteHighlight.Provider value={path}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          colorMode="dark"
          nodesDraggable={false}
          nodesConnectable={false}
          edgesFocusable={false}
          fitView
          fitViewOptions={{ padding: 0.08, maxZoom: 1 }}
          minZoom={0.25}
          maxZoom={1.5}
          onNodeClick={onNodeClick}
          onNodeMouseEnter={(_, node) => setHoveredId(node.id)}
          onNodeMouseLeave={() => setHoveredId(null)}
          onPaneClick={onPaneClick}
        >
          <Background color="#232c40" gap={26} size={1.6} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </PrerequisiteHighlight.Provider>
      {selected && <TopicPanel node={selected} list={list} onClose={() => setSelected(null)} />}
    </div>
  );
}
