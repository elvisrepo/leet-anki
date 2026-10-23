export interface DesignReferenceImage {
  label: string;
  url: string;
}

export interface DesignPhase {
  key: string;
  label: string;
  minutes: number;
  prompt: string;
  deliverables: string[];
  optional?: boolean;
}

export const DESIGN_PHASES: DesignPhase[] = [
  {
    key: 'requirements',
    label: 'Requirements',
    minutes: 5,
    prompt:
      'Clarify functional and non-functional requirements, scale assumptions, and what is explicitly out of scope.',
    deliverables: ['Functional requirements', 'Scale + latency targets', 'Out of scope'],
  },
  {
    key: 'entities',
    label: 'Core entities',
    minutes: 2,
    prompt: 'Name the core entities, their fields, and the storage that owns each one.',
    deliverables: ['Core entities + fields', 'Storage choice per entity'],
  },
  {
    key: 'api',
    label: 'API design',
    minutes: 5,
    prompt:
      'Define the API surface and request/response shapes. Cover auth, validation, and rate limits.',
    deliverables: ['Endpoints + payloads', 'Auth and rate limits'],
  },
  {
    key: 'flows',
    label: 'Data flow',
    minutes: 4,
    prompt:
      'Trace the main write and read paths end to end. Mark where caching, queues, or indexes enter.',
    deliverables: ['Write path', 'Read path + cache'],
    optional: true,
  },
  {
    key: 'high-level',
    label: 'High-level design',
    minutes: 12,
    prompt:
      'Draw the boxes and arrows: clients, API, services, storage, caches, and queues. Add capacity estimates.',
    deliverables: ['Client → API → services', 'Storage / cache / queue boxes', 'QPS + storage estimates'],
  },
  {
    key: 'deep-dive',
    label: 'Deep dives',
    minutes: 10,
    prompt:
      'Pick the one or two components that decide the design. Go deep on schema, ID generation, fanout, or consistency.',
    deliverables: ['Schema or index design', 'Hot path or bottleneck detail', 'Tradeoffs defended'],
  },
  {
    key: 'wrap-up',
    label: 'Wrap-up',
    minutes: 2,
    prompt:
      'Name failure modes, what changes at 10x traffic, and the open questions you would ask next.',
    deliverables: ['Failure modes', '10x scaling changes', 'Open questions'],
  },
];

export type DesignRubricKey = 'navigation' | 'design' | 'tech' | 'comms';

export interface DesignRubricCategory {
  key: DesignRubricKey;
  label: string;
  short: string;
  description: string;
  signals: string[];
}

export const DESIGN_RUBRIC: DesignRubricCategory[] = [
  {
    key: 'navigation',
    label: 'Problem Navigation',
    short: 'Navigation',
    description: 'Did they turn an ambiguous prompt into a scoped problem?',
    signals: ['Clarifies scope', 'States assumptions', 'Manages the clock'],
  },
  {
    key: 'design',
    label: 'Solution Design',
    short: 'Design',
    description: 'Does the architecture actually solve the stated problem end to end?',
    signals: ['API + data model', 'Read/write flow', 'Deep dive depth'],
  },
  {
    key: 'tech',
    label: 'Technical Excellence',
    short: 'Technical',
    description: 'Are the scale, storage, and failure-mode choices defensible?',
    signals: ['Capacity estimates', 'Bottlenecks + failure modes', 'Tradeoffs defended'],
  },
  {
    key: 'comms',
    label: 'Communication & Collaboration',
    short: 'Communication',
    description: 'Could a teammate follow the reasoning and steer the design?',
    signals: ['Structured delivery', 'Reacts to probes', 'Drives to wrap-up'],
  },
];

export const DESIGN_RUBRIC_MAX = DESIGN_RUBRIC.length * 4;

export type DesignRubricScores = Record<DesignRubricKey, number>;

export interface DesignReview {
  rubric: DesignRubricScores;
  phaseTimes: number[];
  phasesCompleted: number;
}

export const DESIGN_SCORE_LABELS = [
  'Not shown',
  'Needs work',
  'Developing',
  'Solid',
  'Strong',
] as const;

export function createRubricScores(value = 0): DesignRubricScores {
  return {
    navigation: value,
    design: value,
    tech: value,
    comms: value,
  };
}

export function rubricTotal(scores: DesignRubricScores): number {
  return DESIGN_RUBRIC.reduce((total, category) => total + scores[category.key], 0);
}

export function weakestRubricCategory(
  scores: DesignRubricScores,
): DesignRubricCategory | null {
  if (rubricTotal(scores) === 0) return null;
  return DESIGN_RUBRIC.reduce((weakest, category) =>
    scores[category.key] < scores[weakest.key] ? category : weakest,
  );
}

export function isDesignReview(value: unknown): value is DesignReview {
  if (typeof value !== 'object' || value === null) return false;
  const review = value as Record<string, unknown>;
  if (typeof review.rubric !== 'object' || review.rubric === null) return false;
  const rubric = review.rubric as Record<string, unknown>;
  for (const category of DESIGN_RUBRIC) {
    const score = rubric[category.key];
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 4) {
      return false;
    }
  }
  if (!Array.isArray(review.phaseTimes)) return false;
  if (review.phaseTimes.length > DESIGN_PHASES.length) return false;
  if (
    !review.phaseTimes.every(
      (time) =>
        typeof time === 'number' &&
        Number.isFinite(time) &&
        time >= 0 &&
        time <= 24 * 60 * 60,
    )
  ) {
    return false;
  }
  if (
    typeof review.phasesCompleted !== 'number' ||
    !Number.isInteger(review.phasesCompleted) ||
    review.phasesCompleted < 0 ||
    review.phasesCompleted > DESIGN_PHASES.length
  ) {
    return false;
  }
  return true;
}

export interface DesignReviewSummary {
  count: number;
  averages: DesignRubricScores;
  averageTotal: number;
  weakest: DesignRubricCategory | null;
}

export function summarizeDesignReviews(
  reviews: readonly (DesignReview | null | undefined)[],
): DesignReviewSummary {
  const present = reviews.filter((review): review is DesignReview => isDesignReview(review));
  if (present.length === 0) {
    return { count: 0, averages: createRubricScores(), averageTotal: 0, weakest: null };
  }
  const averages = createRubricScores();
  for (const review of present) {
    for (const category of DESIGN_RUBRIC) {
      averages[category.key] += review.rubric[category.key];
    }
  }
  for (const category of DESIGN_RUBRIC) {
    averages[category.key] = Math.round((averages[category.key] / present.length) * 10) / 10;
  }
  return {
    count: present.length,
    averages,
    averageTotal: Math.round(rubricTotal(averages) * 10) / 10,
    weakest: weakestRubricCategory(averages),
  };
}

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
  rubricScores: DesignRubricScores;
}): string {
  const parts = [`design ${formatClock(input.elapsedSeconds)}`];
  parts.push(`phases ${input.phasesCompleted}/${input.totalPhases}`);
  parts.push(`rubric ${rubricTotal(input.rubricScores)}/${DESIGN_RUBRIC_MAX}`);
  const weakest = weakestRubricCategory(input.rubricScores);
  if (weakest) parts.push(`focus: ${weakest.short.toLowerCase()}`);
  return parts.join(' · ');
}
