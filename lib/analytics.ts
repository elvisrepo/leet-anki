import { format, parseISO } from 'date-fns';
import { addDaysStr, type DateStr } from './dates';
import { computeOutstandingIntervals, type CalendarAttemptRow } from './calendar';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface AnalyticsRow extends CalendarAttemptRow {
  difficulty: Difficulty;
}

export interface WeekBucket {
  weekStart: DateStr;
  label: string;
  count: number;
}

export interface SolvedPoint {
  date: DateStr;
  easy: number;
  medium: number;
  hard: number;
  total: number;
}

export interface BacklogPoint {
  date: DateStr;
  count: number;
}

export type MasteryStatus = 'not_started' | 'attempted' | 'solved' | 'mastered';

export interface PatternMasteryRow {
  patternTags: string[];
  status: MasteryStatus;
  successStreak: number;
}

export interface PatternMastery {
  tag: string;
  score: number;
  mastered: number;
  total: number;
}

/** Per-problem review strength: untouched/attempted 0, solved ramps with streak, mastered 1. */
function problemStrength(status: MasteryStatus, successStreak: number): number {
  if (status === 'mastered') return 1;
  if (status !== 'solved') return 0;
  return Math.min(Math.max(successStreak, 0), 3) / 3;
}

/**
 * Average review strength per pattern tag across every problem carrying that tag,
 * sorted strongest first.
 */
export function patternMastery(rows: PatternMasteryRow[]): PatternMastery[] {
  const acc = new Map<string, { sum: number; mastered: number; total: number }>();
  for (const row of rows) {
    const strength = problemStrength(row.status, row.successStreak);
    for (const tag of row.patternTags) {
      const entry = acc.get(tag) ?? { sum: 0, mastered: 0, total: 0 };
      entry.sum += strength;
      entry.total += 1;
      if (row.status === 'mastered') entry.mastered += 1;
      acc.set(tag, entry);
    }
  }

  return [...acc.entries()]
    .map(([tag, { sum, mastered, total }]) => ({ tag, score: total > 0 ? sum / total : 0, mastered, total }))
    .sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag));
}

function shortDate(date: DateStr): string {
  return format(parseISO(date), 'MMM d');
}

/** Monday of the ISO week containing the date. */
export function mondayOf(date: DateStr): DateStr {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

/** Attempt count per week for the last `weeks` weeks (Monday-anchored, oldest first). */
export function weeklyReviews(rows: AnalyticsRow[], today: DateStr, weeks = 12): WeekBucket[] {
  const currentWeek = mondayOf(today);
  const buckets: WeekBucket[] = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const weekStart = addDaysStr(currentWeek, -7 * i);
    buckets.push({ weekStart, label: shortDate(weekStart), count: 0 });
  }

  const index = new Map(buckets.map((b, i) => [b.weekStart, i]));
  for (const row of rows) {
    const idx = index.get(mondayOf(row.studyDate));
    if (idx !== undefined) buckets[idx].count += 1;
  }
  return buckets;
}

/**
 * Cumulative problems solved (first `independent` attempt per problem) by difficulty,
 * sampled at weekly boundaries over the window.
 */
export function cumulativeSolvedByDifficulty(
  rows: AnalyticsRow[],
  today: DateStr,
  weeks = 26,
): SolvedPoint[] {
  const firstSolved = new Map<number, { date: DateStr; difficulty: Difficulty }>();
  for (const row of rows) {
    if (row.outcome !== 'independent') continue;
    const existing = firstSolved.get(row.problemId);
    if (!existing || row.studyDate < existing.date) {
      firstSolved.set(row.problemId, { date: row.studyDate, difficulty: row.difficulty });
    }
  }
  const solved = [...firstSolved.values()].sort((a, b) => a.date.localeCompare(b.date));

  const currentWeek = mondayOf(today);
  let easy = 0;
  let medium = 0;
  let hard = 0;
  let cursor = 0;
  const points: SolvedPoint[] = [];

  for (let i = weeks - 1; i >= 0; i -= 1) {
    const end = addDaysStr(addDaysStr(currentWeek, -7 * i), 6);
    while (cursor < solved.length && solved[cursor].date <= end) {
      const d = solved[cursor].difficulty;
      if (d === 'easy') easy += 1;
      else if (d === 'medium') medium += 1;
      else hard += 1;
      cursor += 1;
    }
    points.push({ date: end, easy, medium, hard, total: easy + medium + hard });
  }
  return points;
}

/** Number of problems due-and-not-cleared per day over the last `days` days. */
export function overdueBacklogSeries(rows: AnalyticsRow[], today: DateStr, days = 60): BacklogPoint[] {
  const intervals = computeOutstandingIntervals(rows);
  const from = addDaysStr(today, -(days - 1));

  const delta = new Map<DateStr, number>();
  for (const iv of intervals) {
    delta.set(iv.due, (delta.get(iv.due) ?? 0) + 1);
    if (iv.clearedOn) delta.set(iv.clearedOn, (delta.get(iv.clearedOn) ?? 0) - 1);
  }

  const keys = [...delta.keys()].sort();
  let cursor: DateStr = keys[0] && keys[0] < from ? keys[0] : from;
  let running = 0;
  const series: BacklogPoint[] = [];
  while (cursor <= today) {
    running += delta.get(cursor) ?? 0;
    if (cursor >= from) series.push({ date: cursor, count: Math.max(0, running) });
    cursor = addDaysStr(cursor, 1);
  }
  return series;
}
