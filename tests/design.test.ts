import { describe, expect, it } from 'vitest';
import {
  composeDesignNote,
  DESIGN_PHASES,
  DESIGN_RUBRIC,
  formatClock,
  sceneHasElements,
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
    expect(new Set(DESIGN_PHASES.map((p) => p.key)).size).toBe(DESIGN_PHASES.length);
    for (const p of DESIGN_PHASES) expect(p.prompt.length).toBeGreaterThan(20);
  });
});

describe('composeDesignNote', () => {
  it('composes elapsed, phases and rubric coverage', () => {
    const note = composeDesignNote({
      elapsedSeconds: 2520,
      phasesCompleted: 5,
      totalPhases: 5,
      covered: [DESIGN_RUBRIC[0], DESIGN_RUBRIC[1]],
    });
    expect(note).toContain('design 42:00');
    expect(note).toContain('phases 5/5');
    expect(note).toContain('rubric 2/7');
  });

  it('lists missing rubric items without parentheticals', () => {
    const note = composeDesignNote({
      elapsedSeconds: 60,
      phasesCompleted: 2,
      totalPhases: 5,
      covered: [DESIGN_RUBRIC[0]],
    });
    expect(note).toContain('missed:');
    expect(note).toContain('non-functional requirements');
    expect(note).toContain('capacity estimation');
    expect(note).not.toContain('(scale, latency, consistency)');
  });

  it('omits the missed list when coverage is full', () => {
    const note = composeDesignNote({
      elapsedSeconds: 100,
      phasesCompleted: 5,
      totalPhases: 5,
      covered: [...DESIGN_RUBRIC],
    });
    expect(note).not.toContain('missed');
    expect(note).toContain('rubric 7/7');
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
