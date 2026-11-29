/** Pure roadmap classification logic (PLAN.md §8). No I/O — easy to unit test. */

export type TopicState = 'not_started' | 'in_progress' | 'complete';

export interface TopicRollup {
  slug: string;
  name: string;
  total: number;
  solved: number;
  started: number;
  dueCount: number;
  overdueCount: number;
}

/**
 * grey = not started · blue = in progress · green = complete (all problems solved).
 * An overdue count is a separate badge, orthogonal to the state.
 */
export function classifyTopic(rollup: Pick<TopicRollup, 'total' | 'solved' | 'started'>): TopicState {
  if (rollup.total > 0 && rollup.solved >= rollup.total) return 'complete';
  if (rollup.started > 0 || rollup.solved > 0) return 'in_progress';
  return 'not_started';
}

export const TOPIC_STATE_LABELS: Record<TopicState, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  complete: 'Complete',
};

export type RoadmapNode = {
  id: string;
  label: string;
  x: number;
  y: number;
  total: number;
  solved: number;
  mastered: number;
  solvedWithoutMastery: number;
  dueCount: number;
  overdueCount: number;
  state: TopicState;
  nextProblem: { slug: string; title: string } | null;
};

export interface RoadmapData {
  canvas: { width: number; height: number };
  nodes: RoadmapNode[];
  edges: { from: string; to: string }[];
}

export function getPrerequisitePath(edges: RoadmapData['edges'], topicId: string) {
  const topicIds = new Set([topicId]);
  const edgeIndexes = new Set<number>();

  // Adding an upstream topic to the set also queues it for traversal.
  for (const id of topicIds) {
    edges.forEach((edge, index) => {
      if (edge.to === id) {
        edgeIndexes.add(index);
        topicIds.add(edge.from);
      }
    });
  }

  return { topicIds, edgeIndexes };
}
