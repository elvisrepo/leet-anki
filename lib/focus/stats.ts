import { addDaysStr, daysBetween } from '../dates';
import type { FocusGoal, FocusSummary } from './model';
export function focusDuration(seconds: number) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m ? `${m}m${s ? ` ${s}s` : ''}` : `${s}s`;
}
export function focusPeriod(rows: FocusSummary[], from: string, to: string, goal: FocusGoal) {
  const days = rows.filter(day => day.date >= from && day.date <= to);
  let workingDays = 0;
  for (let date = from; daysBetween(date, to) >= 0; date = addDaysStr(date, 1)) if (goal.workingDays.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) workingDays++;
  const focusSeconds = days.reduce((n, day) => n + day.focusSeconds, 0), sessions = days.reduce((n, day) => n + day.sessions, 0), breakSeconds = days.reduce((n, day) => n + day.breakSeconds, 0);
  return { days, workingDays, focusSeconds, sessions, breakSeconds, averageSeconds: workingDays ? focusSeconds / workingDays : 0, averageSessions: workingDays ? sessions / workingDays : 0 };
}
