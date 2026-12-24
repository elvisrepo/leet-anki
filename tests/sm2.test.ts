import { describe, expect, it } from 'vitest';
import { SM2_INITIAL, sm2Schedule, type Sm2State } from '../lib/sm2';

const today = '2026-10-17';
const state = (partial: Partial<Sm2State> = {}): Sm2State => ({ ...SM2_INITIAL, ...partial });

describe('sm2Schedule', () => {
  it('first successful rep schedules 1 day', () => {
    const r = sm2Schedule({ state: state(), hasSolvedIndependently: false }, 'independent', today);
    expect(r).toMatchObject({
      repetitions: 1,
      intervalDays: 1,
      nextReviewDate: '2026-10-18',
      status: 'solved',
    });
  });

  it('second successful rep schedules 6 days', () => {
    const r = sm2Schedule(
      { state: state({ repetitions: 1, intervalDays: 1 }), hasSolvedIndependently: true },
      'hints',
      today,
    );
    expect(r).toMatchObject({ repetitions: 2, intervalDays: 6, nextReviewDate: '2026-10-23' });
  });

  it('third rep multiplies the previous interval by the old ease factor', () => {
    const r = sm2Schedule(
      { state: state({ repetitions: 2, intervalDays: 6, easeFactor: 2.5 }), hasSolvedIndependently: true },
      'independent',
      today,
    );
    expect(r.repetitions).toBe(3);
    expect(r.intervalDays).toBe(15); // round(6 * 2.5)
    expect(r.easeFactor).toBe(2.6); // +0.1 for q=5
  });

  it('failure resets repetitions and schedules 1 day, lowering ease', () => {
    const r = sm2Schedule(
      { state: state({ repetitions: 5, intervalDays: 40, easeFactor: 2.5 }), hasSolvedIndependently: true },
      'fail',
      today,
    );
    expect(r).toMatchObject({ repetitions: 0, intervalDays: 1, nextReviewDate: '2026-10-18' });
    expect(r.easeFactor).toBe(1.7); // −0.8 for q=0
    expect(r.status).toBe('solved'); // solved before, so not demoted to attempted
  });

  it('hints (q=3) lowers ease by 0.14', () => {
    const r = sm2Schedule({ state: state({ easeFactor: 2.5 }), hasSolvedIndependently: false }, 'hints', today);
    expect(r.easeFactor).toBe(2.36);
  });

  it('solution (q=2) lowers ease by 0.32 and never counts as solved', () => {
    const r = sm2Schedule({ state: state(), hasSolvedIndependently: false }, 'solution', today);
    expect(r.easeFactor).toBe(2.18);
    expect(r.repetitions).toBe(0);
    expect(r.status).toBe('attempted');
  });

  it('floors the ease factor at 1.3', () => {
    let s = state({ easeFactor: 1.5 });
    for (let i = 0; i < 5; i += 1) {
      s = sm2Schedule({ state: s, hasSolvedIndependently: false }, 'fail', today);
    }
    expect(s.easeFactor).toBe(1.3);
  });

  it('marks mastered once the interval reaches 21 days', () => {
    const r = sm2Schedule(
      {
        state: state({ repetitions: 3, intervalDays: 15, easeFactor: 2.5 }),
        hasSolvedIndependently: true,
      },
      'independent',
      today,
    );
    expect(r.intervalDays).toBe(38);
    expect(r.status).toBe('mastered');
  });

  it('needs an independent solve to be mastered', () => {
    const mature = state({ repetitions: 3, intervalDays: 15, easeFactor: 2.5 });
    expect(sm2Schedule({ state: mature, hasSolvedIndependently: false }, 'hints', today).status).toBe('attempted');
    expect(sm2Schedule({ state: mature, hasSolvedIndependently: false }, 'independent', today).status).toBe('mastered');
  });

  it('is deterministic', () => {
    const input = {
      state: state({ repetitions: 2, intervalDays: 6, easeFactor: 2.3 }),
      hasSolvedIndependently: true,
    };
    const a = sm2Schedule(input, 'hints', today);
    const b = sm2Schedule(input, 'hints', today);
    expect(a).toEqual(b);
  });
});
