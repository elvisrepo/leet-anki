export interface DesignPhase {
  key: string;
  label: string;
  minutes: number;
  prompt: string;
}

export const DESIGN_PHASES: DesignPhase[] = [
  {
    key: 'requirements',
    label: 'Requirements',
    minutes: 5,
    prompt:
      'Clarify functional and non-functional requirements, scale assumptions, and what is out of scope.',
  },
  {
    key: 'api',
    label: 'API + estimation',
    minutes: 5,
    prompt:
      'Sketch the API surface, then estimate capacity: QPS, storage growth, bandwidth (use round numbers).',
  },
  {
    key: 'high-level',
    label: 'High-level design',
    minutes: 10,
    prompt:
      'Draw the boxes on the board: clients, services, storage, caches, queues. Trace the main read and write flows.',
  },
  {
    key: 'deep-dive',
    label: 'Deep dive',
    minutes: 15,
    prompt:
      'Pick the core component (storage schema, ID generation, fanout, consistency) and design it in detail.',
  },
  {
    key: 'wrap-up',
    label: 'Bottlenecks + wrap-up',
    minutes: 5,
    prompt:
      'Name single points of failure, hot keys/partitions, the tradeoffs you chose, and what changes at 10x traffic.',
  },
];

export const DESIGN_RUBRIC = [
  'Functional requirements',
  'Non-functional requirements (scale, latency, consistency)',
  'API design',
  'Data model / storage choices',
  'Capacity estimation (QPS, storage, bandwidth)',
  'Failure modes & bottlenecks',
  'Tradeoffs explicitly defended',
];

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function sceneHasElements(scene: unknown): boolean {
  if (typeof scene !== 'object' || scene === null) return false;
  const elements = (scene as { elements?: unknown }).elements;
  return Array.isArray(elements) && elements.length > 0;
}

export function composeDesignNote(input: {
  elapsedSeconds: number;
  phasesCompleted: number;
  totalPhases: number;
  covered: string[];
}): string {
  const parts = [`design ${formatClock(input.elapsedSeconds)}`];
  parts.push(`phases ${input.phasesCompleted}/${input.totalPhases}`);
  parts.push(`rubric ${input.covered.length}/${DESIGN_RUBRIC.length}`);
  const missing = DESIGN_RUBRIC.filter((r) => !input.covered.includes(r));
  if (missing.length > 0) {
    const short = missing.map((m) => m.replace(/\s*\(.*\)/, '').toLowerCase()).join(', ');
    parts.push(`missed: ${short}`);
  }
  return parts.join(' · ');
}
