import { describe, expect, it } from 'vitest';
import {
  composeDesignNote,
  createRubricScores,
  DESIGN_PHASES,
  DESIGN_RUBRIC,
  DESIGN_RUBRIC_MAX,
  formatClock,
  isDesignReview,
  rubricTotal,
  sceneHasElements,
  summarizeDesignReviews,
  weakestRubricCategory,
  type DesignReview,
} from '../lib/design';

describe('formatClock', () => {
  it('formats minutes and zero-padded seconds', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(2520)).toBe('42:00');
  });
});

describe('DESIGN_PHASES', () => {
  it('sums to a 40 minute session with unique keys', () => {
    const total = DESIGN_PHASES.reduce((a, p) => a + p.minutes, 0);
    expect(total).toBe(40);
    expect(DESIGN_PHASES).toHaveLength(7);
    expect(new Set(DESIGN_PHASES.map((p) => p.key)).size).toBe(DESIGN_PHASES.length);
    for (const p of DESIGN_PHASES) {
      expect(p.prompt.length).toBeGreaterThan(20);
      expect(p.deliverables.length).toBeGreaterThan(0);
    }
  });
});

describe('DESIGN_RUBRIC', () => {
  it('has four dimensions worth 16 points', () => {
    expect(DESIGN_RUBRIC).toHaveLength(4);
    expect(DESIGN_RUBRIC_MAX).toBe(16);
    expect(new Set(DESIGN_RUBRIC.map((category) => category.key)).size).toBe(4);
  });
});

describe('rubric helpers', () => {
  it('totals scores and picks the first weakest dimension', () => {
    const scores = { navigation: 3, design: 2, tech: 2, comms: 4 };
    expect(rubricTotal(scores)).toBe(11);
    expect(weakestRubricCategory(scores)?.key).toBe('design');
  });

  it('returns no weakest dimension before anything is scored', () => {
    expect(weakestRubricCategory(createRubricScores())).toBeNull();
  });

  it('summarizes reviews with rounded averages', () => {
    const reviews: DesignReview[] = [
      { rubric: { navigation: 3, design: 3, tech: 2, comms: 3 }, phaseTimes: [300], phasesCompleted: 7 },
      { rubric: { navigation: 4, design: 2, tech: 1, comms: 4 }, phaseTimes: [240], phasesCompleted: 6 },
    ];
    const summary = summarizeDesignReviews(reviews);
    expect(summary.count).toBe(2);
    expect(summary.averages).toEqual({ navigation: 3.5, design: 2.5, tech: 1.5, comms: 3.5 });
    expect(summary.averageTotal).toBe(11);
    expect(summary.weakest?.key).toBe('tech');
  });

  it('ignores missing reviews', () => {
    expect(summarizeDesignReviews([null, undefined])).toEqual({
      count: 0,
      averages: createRubricScores(),
      averageTotal: 0,
      weakest: null,
    });
  });
});

describe('isDesignReview', () => {
  const valid: DesignReview = {
    rubric: { navigation: 3, design: 3, tech: 2, comms: 4 },
    phaseTimes: [300, 120, 300, 240, 720, 600, 120],
    phasesCompleted: 7,
  };

  it('accepts a complete review', () => {
    expect(isDesignReview(valid)).toBe(true);
  });

  it('rejects malformed scores, times and phase counts', () => {
    expect(isDesignReview({ ...valid, rubric: { ...valid.rubric, tech: 5 } })).toBe(false);
    expect(isDesignReview({ ...valid, rubric: { navigation: 1 } })).toBe(false);
    expect(isDesignReview({ ...valid, phaseTimes: [-1] })).toBe(false);
    expect(isDesignReview({ ...valid, phasesCompleted: 8 })).toBe(false);
    expect(isDesignReview(null)).toBe(false);
    expect(isDesignReview('review')).toBe(false);
  });
});

describe('composeDesignNote', () => {
  it('composes elapsed, phases, rubric total and weakest focus', () => {
    const note = composeDesignNote({
      elapsedSeconds: 2520,
      phasesCompleted: 7,
      totalPhases: 7,
      rubricScores: { navigation: 3, design: 3, tech: 2, comms: 3 },
    });
    expect(note).toBe('design 42:00 · phases 7/7 · rubric 11/16 · focus: technical');
  });

  it('omits the focus label when nothing is scored', () => {
    const note = composeDesignNote({
      elapsedSeconds: 60,
      phasesCompleted: 0,
      totalPhases: 7,
      rubricScores: createRubricScores(),
    });
    expect(note).toBe('design 1:00 · phases 0/7 · rubric 0/16');
  });
});

describe('sceneHasElements', () => {
  it('accepts an excalidraw scene with at least one element', () => {
    expect(sceneHasElements({ type: 'excalidraw', elements: [{ id: 'a' }] })).toBe(true);
  });

  it('rejects empty, missing or malformed scenes', () => {
    expect(sceneHasElements({ type: 'excalidraw', elements: [] })).toBe(false);
    expect(sceneHasElements({})).toBe(false);
    expect(sceneHasElements(null)).toBe(false);
    expect(sceneHasElements('scene')).toBe(false);
    expect(sceneHasElements({ elements: 'nope' })).toBe(false);
  });
});
