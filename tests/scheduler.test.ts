import { describe, expect, it } from 'vitest';
import { deriveStatus, LADDERS, schedule, type Outcome, type ScheduleInput, type ScheduleResult } from '../lib/scheduler';

const TODAY = '2026-10-16';
const base = { currentStreak: 0, hasSolvedIndependently: false, totalAttempts: 0 };

describe('schedule — interval ladders', () => {
  const outcomes: Exclude<Outcome, 'fail'>[] = ['independent', 'hints', 'solution'];

  for (const outcome of outcomes) {
    const ladder = LADDERS[outcome];
    for (let streak = 0; streak <= 5; streak++) {
      it(`${outcome} @ streak ${streak} → +${ladder[Math.min(streak, ladder.length - 1)]}d, streak ${streak + 1}`, () => {
        const result = schedule({ ...base, currentStreak: streak }, outcome, TODAY);
        const expectedInterval = ladder[Math.min(streak, ladder.length - 1)];
        expect(result.intervalDays).toBe(expectedInterval);
        expect(result.successStreak).toBe(streak + 1);
        expect(result.nextReviewDate).toBe(
          new Date(Date.UTC(2026, 9, 16) + expectedInterval * 86400000)
            .toISOString()
            .slice(0, 10),
        );
      });
    }
  }

  it('clamps at the last ladder rung', () => {
    expect(schedule({ ...base, currentStreak: 10 }, 'independent', TODAY).intervalDays).toBe(90);
    expect(schedule({ ...base, currentStreak: 10 }, 'hints', TODAY).intervalDays).toBe(60);
    expect(schedule({ ...base, currentStreak: 10 }, 'solution', TODAY).intervalDays).toBe(60);
  });
});

describe('schedule — fail', () => {
  it('always reschedules +1 day and resets the streak', () => {
    for (const streak of [0, 1, 5]) {
      const result = schedule({ ...base, currentStreak: streak }, 'fail', TODAY);
      expect(result.intervalDays).toBe(1);
      expect(result.successStreak).toBe(0);
      expect(result.nextReviewDate).toBe('2026-10-17');
    }
  });
});

describe('schedule — status derivation', () => {
  it('not solved independently → attempted', () => {
    expect(schedule(base, 'solution', TODAY).status).toBe('attempted');
    expect(schedule(base, 'hints', TODAY).status).toBe('attempted');
    expect(schedule(base, 'fail', TODAY).status).toBe('attempted');
  });

  it('independent solve → solved', () => {
    expect(schedule(base, 'independent', TODAY).status).toBe('solved');
  });

  it('streak >= 3 → mastered', () => {
    const r = schedule({ ...base, currentStreak: 2, hasSolvedIndependently: true }, 'fail', TODAY);
    expect(r.status).toBe('solved');
    const m = schedule(
      { ...base, currentStreak: 2, hasSolvedIndependently: true },
      'hints',
      TODAY,
    );
    expect(m.status).toBe('mastered');
  });

  it('deriveStatus demotes mastered after a fail but stays solved once ever independent', () => {
    expect(deriveStatus(3, true)).toBe('mastered');
    expect(deriveStatus(0, true)).toBe('solved');
    expect(deriveStatus(0, false)).toBe('attempted');
  });

  it.each(['hints', 'solution'] as const)('never masters a problem through %s alone', (outcome) => {
    let state: ScheduleInput = base;
    for (let i = 0; i < 6; i++) {
      const result = schedule(state, outcome, TODAY);
      expect(result.status).toBe('attempted');
      state = { ...result, currentStreak: result.successStreak };
    }
    expect(schedule(state, 'independent', TODAY).status).toBe('mastered');
  });
});

describe('schedule — plan worked example (§5.3)', () => {
  it('reproduces the documented sequence', () => {
    let streak = 0;
    let solved = false;

    // Day 1: needed solution → +1d, streak 1
    let r = schedule({ currentStreak: streak, hasSolvedIndependently: solved, totalAttempts: 0 }, 'solution', '2026-10-01');
    expect(r.nextReviewDate).toBe('2026-10-02');
    expect(r.successStreak).toBe(1);
    streak = r.successStreak;
    solved = r.hasSolvedIndependently;

    // Day 2: hints → +7d, streak 2
    r = schedule({ currentStreak: streak, hasSolvedIndependently: solved, totalAttempts: 1 }, 'hints', '2026-10-02');
    expect(r.nextReviewDate).toBe('2026-10-09');
    expect(r.successStreak).toBe(2);

    // Day 9: independent → +90d, streak 3, mastered
    r = schedule({ currentStreak: r.successStreak, hasSolvedIndependently: r.hasSolvedIndependently, totalAttempts: 2 }, 'independent', '2026-10-09');
    expect(r.nextReviewDate).toBe('2027-01-07');
    expect(r.successStreak).toBe(3);
    expect(r.status).toBe('mastered');

    // Day 99: fail → +1d, streak 0, back to solved
    r = schedule({ currentStreak: r.successStreak, hasSolvedIndependently: r.hasSolvedIndependently, totalAttempts: 3 }, 'fail', '2027-01-07');
    expect(r.nextReviewDate).toBe('2027-01-08');
    expect(r.successStreak).toBe(0);
    expect(r.status).toBe('solved');

    // Day 100: independent → +7d, streak 1
    r = schedule({ currentStreak: r.successStreak, hasSolvedIndependently: r.hasSolvedIndependently, totalAttempts: 4 }, 'independent', '2027-01-08');
    expect(r.nextReviewDate).toBe('2027-01-15');
    expect(r.successStreak).toBe(1);
    expect(r.status).toBe('solved');
  });
});

describe('schedule — bookkeeping', () => {
  it('tracks totalAttempts and independent solves', () => {
    const toInput = (r: ScheduleResult): ScheduleInput => ({
      currentStreak: r.successStreak,
      hasSolvedIndependently: r.hasSolvedIndependently,
      totalAttempts: r.totalAttempts,
    });
    const r1 = schedule(base, 'hints', TODAY);
    expect(r1.totalAttempts).toBe(1);
    expect(r1.hasSolvedIndependently).toBe(false);
    const r2 = schedule(toInput(r1), 'independent', TODAY);
    expect(r2.totalAttempts).toBe(2);
    expect(r2.hasSolvedIndependently).toBe(true);
    const r3 = schedule(toInput(r2), 'fail', TODAY);
    expect(r3.totalAttempts).toBe(3);
    expect(r3.hasSolvedIndependently).toBe(true);
  });
});
