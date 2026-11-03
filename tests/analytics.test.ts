import { describe, expect, it } from 'vitest';
import {
  cumulativeSolvedByDifficulty,
  cumulativeSolvedHistory,
  solvedChartWindow,
  practiceOutcomeCounts,
  analyticsPracticeProblems,
  mondayOf,
  overdueBacklogSeries,
  patternMastery,
  weeklyReviews,
  type AnalyticsRow,
  type PatternMasteryRow,
} from '../lib/analytics';

function row(
  problemId: number,
  studyDate: string,
  outcome: AnalyticsRow['outcome'],
  difficulty: AnalyticsRow['difficulty'] = 'medium',
): AnalyticsRow {
  return {
    problemId,
    studyDate,
    outcome,
    difficulty,
    attemptedAt: new Date(`${studyDate}T12:00:00Z`),
  };
}

describe('mondayOf', () => {
  it('snaps any weekday to its Monday', () => {
    expect(mondayOf('2026-10-16')).toBe('2026-10-12'); // Friday → Monday
    expect(mondayOf('2026-10-12')).toBe('2026-10-12'); // Monday itself
    expect(mondayOf('2026-10-18')).toBe('2026-10-12'); // Sunday belongs to same week
  });
});

describe('weeklyReviews', () => {
  const today = '2026-10-16';

  it('returns a zeroed window oldest-first', () => {
    const weeks = weeklyReviews([], today, 4);
    expect(weeks.map((w) => w.weekStart)).toEqual([
      '2026-09-21',
      '2026-09-28',
      '2026-10-05',
      '2026-10-12',
    ]);
    expect(weeks.every((w) => w.count === 0)).toBe(true);
  });

  it('buckets attempts by their ISO week', () => {
    const rows = [
      row(1, '2026-10-12', 'independent'),
      row(1, '2026-10-14', 'hints'),
      row(2, '2026-10-18', 'fail'),
      row(3, '2026-10-04', 'solution'), // Sunday → week of Sep 28
      row(4, '2026-09-01', 'solution'), // outside window
    ];
    const weeks = weeklyReviews(rows, today, 4);
    expect(weeks.map((w) => w.count)).toEqual([0, 1, 0, 2]);
  });
});

describe('cumulativeSolvedByDifficulty', () => {
  const today = '2026-10-16';

  it('counts only the first independent attempt per problem', () => {
    const rows = [
      row(1, '2026-10-12', 'solution', 'easy'),
      row(1, '2026-10-14', 'independent', 'easy'),
      row(1, '2026-10-16', 'independent', 'easy'), // repeat — not double-counted
    ];
    const points = cumulativeSolvedByDifficulty(rows, today, 2);
    expect(points.at(-1)).toEqual({ date: '2026-10-16', easy: 1, medium: 0, hard: 0, total: 1 });
  });

  it('splits by difficulty and grows cumulatively', () => {
    const rows = [
      row(1, '2026-10-01', 'independent', 'easy'),
      row(2, '2026-10-08', 'independent', 'hard'),
      row(3, '2026-10-14', 'independent', 'easy'),
    ];
    const points = cumulativeSolvedByDifficulty(rows, today, 3);
    expect(points.map((p) => p.total)).toEqual([1, 2, 3]);
    expect(points.at(-1)).toEqual({ date: '2026-10-16', easy: 2, medium: 0, hard: 1, total: 3 });
  });

  it('is all zeroes with no data', () => {
    const points = cumulativeSolvedByDifficulty([], today, 2);
    expect(points.every((p) => p.total === 0)).toBe(true);
  });
});

describe('overdueBacklogSeries', () => {
  const today = '2026-10-16';

  it('rises on the due date and falls when cleared', () => {
    const rows = [
      row(1, '2026-10-10', 'fail'), // due 10-11
      row(1, '2026-10-14', 'independent'), // clears 10-11..10-13; next due 10-21
    ];
    const series = overdueBacklogSeries(rows, today, 10);
    const at = (d: string) => series.find((p) => p.date === d)?.count;
    expect(at('2026-10-10')).toBe(0);
    expect(at('2026-10-11')).toBe(0);
    expect(at('2026-10-12')).toBe(1);
    expect(at('2026-10-13')).toBe(1);
    expect(at('2026-10-14')).toBe(0);
    expect(at('2026-10-16')).toBe(0);
  });

  it('never clears when a problem is left hanging', () => {
    const rows = [row(1, '2026-10-10', 'solution')]; // due 10-11, never cleared
    const series = overdueBacklogSeries(rows, today, 10);
    expect(series.find((p) => p.date === '2026-10-11')?.count).toBe(0);
    expect(series.at(-1)?.count).toBe(1);
  });

  it('counts multiple problems independently', () => {
    const rows = [row(1, '2026-10-10', 'fail'), row(2, '2026-10-11', 'fail')]; // due 10-11, 10-12
    const series = overdueBacklogSeries(rows, today, 10);
    expect(series.find((p) => p.date === '2026-10-11')?.count).toBe(0);
    expect(series.find((p) => p.date === '2026-10-12')?.count).toBe(1);
    expect(series.find((p) => p.date === '2026-10-13')?.count).toBe(2);
    expect(series.at(-1)?.count).toBe(2);
  });

  it('returns exactly the requested window', () => {
    const series = overdueBacklogSeries([], today, 7);
    expect(series).toHaveLength(7);
    expect(series[0].date).toBe('2026-10-10');
    expect(series.at(-1)?.date).toBe('2026-10-16');
  });
});

describe('patternMastery', () => {
  const row = (
    patternTags: string[],
    status: PatternMasteryRow['status'],
    successStreak = 0,
  ): PatternMasteryRow => ({ patternTags, status, successStreak });

  it('returns nothing for no rows', () => {
    expect(patternMastery([])).toEqual([]);
  });

  it('scores untouched and attempted problems at zero', () => {
    const result = patternMastery([
      row(['two-pointers'], 'not_started'),
      row(['two-pointers'], 'attempted', 2),
    ]);
    expect(result).toEqual([{ tag: 'two-pointers', score: 0, mastered: 0, total: 2 }]);
  });

  it('ramps solved problems by success streak', () => {
    const result = patternMastery([row(['sliding-window'], 'solved', 1)]);
    expect(result[0].score).toBeCloseTo(1 / 3);
  });

  it('caps solved strength at streak 3 and marks mastered at 1', () => {
    const result = patternMastery([
      row(['hash-map'], 'solved', 5),
      row(['hash-map'], 'mastered', 3),
    ]);
    expect(result[0].score).toBe(1);
    expect(result[0].mastered).toBe(1);
  });

  it('counts multi-tag problems in each tag and averages per tag', () => {
    const result = patternMastery([
      row(['graph', 'bfs'], 'mastered', 3),
      row(['graph'], 'not_started'),
      row(['bfs'], 'solved', 3),
    ]);
    const graph = result.find((r) => r.tag === 'graph')!;
    const bfs = result.find((r) => r.tag === 'bfs')!;
    expect(graph.score).toBe(0.5);
    expect(bfs.score).toBe(1);
    expect(graph.total).toBe(2);
    expect(bfs.total).toBe(2);
  });

  it('sorts by score descending, then tag', () => {
    const result = patternMastery([
      row(['low'], 'not_started'),
      row(['high'], 'mastered', 3),
      row(['mid'], 'solved', 3),
    ]);
    expect(result.map((r) => r.tag)).toEqual(['high', 'mid', 'low']);
  });
});

describe('analytics metric definitions', () => {
  it('separates unique practiced problems from independent solves and assisted outcomes', () => {
    expect(practiceOutcomeCounts([row(1,'2026-10-20','independent'),row(1,'2026-10-21','independent'),row(2,'2026-10-21','solution'),row(3,'2026-10-21','hints')])).toEqual({practiced:3,independent:1,hints:1,solution:1,fail:0});
    expect(practiceOutcomeCounts([row(2,'2026-10-20','solution'),row(2,'2026-10-21','hints'),row(2,'2026-10-22','fail')])).toMatchObject({practiced:1,hints:1,solution:0,fail:0});
  });
  it('uses canonical solve dates even when restored progress has no attempts, and ends today', () => {
    const points=cumulativeSolvedHistory([{problemId:1,studyDate:'2025-01-01',difficulty:'easy'},{problemId:2,studyDate:'2026-10-15',difficulty:'hard'},{problemId:3,studyDate:'2026-10-17',difficulty:'easy'}],'2026-10-16',2);
    expect(points.at(-1)).toEqual({date:'2026-10-16',easy:1,medium:0,hard:1,total:2});
  });
  it('does not call a problem overdue when it is due today or cleared on its due date', () => {
    expect(overdueBacklogSeries([row(1,'2026-10-15','fail')],'2026-10-16',2).at(-1)?.count).toBe(0);
    expect(overdueBacklogSeries([row(1,'2026-10-14','fail'),row(1,'2026-10-15','independent')],'2026-10-16',3).every(p=>p.count===0)).toBe(true);
  });
});

describe('analytics problem drill-down', () => {
  it('uses one row per practiced problem and keeps restored independent progress in its group', () => {
    const base = { difficulty: 'easy' as const, status: 'attempted' as const, nextReviewDate: null };
    const problems = analyticsPracticeProblems([
      { ...base, id: 1, slug: 'one', title: 'One', independentlySolved: true },
      { ...base, id: 2, slug: 'two', title: 'Two', independentlySolved: false },
      { ...base, id: 3, slug: 'three', title: 'Three', independentlySolved: true },
      { ...base, id: 4, slug: 'four', title: 'Four', independentlySolved: false, status: 'not_started' },
    ], [row(1, '2026-10-12', 'solution'), row(1, '2026-10-15', 'independent'), row(2, '2026-10-16', 'hints'), row(2, '2026-10-17', 'fail')]);
    expect(problems.map((problem) => problem.id)).toEqual([2, 1, 3]);
    expect(problems.filter((problem) => problem.bestOutcome === 'independent')).toHaveLength(2);
    expect(problems[0]).toMatchObject({ bestOutcome: 'hints', lastStudyDate: '2026-10-17', loggedAttempts: 2 });
    expect(problems[2]).toMatchObject({ bestOutcome: 'independent', lastStudyDate: null, loggedAttempts: 0 });
  });
});

describe('adaptive solved chart window', () => {
  it('shows recent activity on a daily scale and ignores future solves', () => {
    const points = solvedChartWindow([
      { problemId: 1, studyDate: '2026-11-01', difficulty: 'easy' },
      { problemId: 1, studyDate: '2026-11-02', difficulty: 'easy' },
      { problemId: 2, studyDate: '2026-11-03', difficulty: 'hard' },
    ], '2026-11-02');
    expect(points).toHaveLength(7); expect(points[0].total).toBe(0);
    expect(points.at(-1)).toMatchObject({ date: '2026-11-02', easy: 1, hard: 0, total: 1 });
  });
  it('keeps solves older than the selected range in cumulative totals', () => {
    const points = solvedChartWindow([
      { problemId: 1, studyDate: '2026-01-01', difficulty: 'easy' },
      { problemId: 2, studyDate: '2026-11-01', difficulty: 'medium' },
    ], '2026-11-02', '7');
    expect(points[0]).toMatchObject({ date: '2026-10-27', total: 1 });
    expect(points.at(-1)).toMatchObject({ easy: 1, medium: 1, total: 2 });
    expect(solvedChartWindow([], '2026-11-02', '30')).toHaveLength(30);
    expect(solvedChartWindow([], '2026-11-02', '90')).toHaveLength(90);
  });
  it('bounds Auto for old histories without dropping earlier solves', () => {
    const points = solvedChartWindow([{ problemId:1, studyDate:'2020-01-01', difficulty:'hard' }], '2026-11-02');
    expect(points).toHaveLength(182); expect(points[0].total).toBe(1); expect(points.at(-1)?.total).toBe(1);
  });
});
