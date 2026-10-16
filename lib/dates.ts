import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';

/** ISO calendar date, `YYYY-MM-DD`. All scheduling math is date-only. */
export type DateStr = string;

const DATE_FMT = /^\d{4}-\d{2}-\d{2}$/;

export function assertDateStr(value: string): DateStr {
  if (!DATE_FMT.test(value)) throw new Error(`Not a YYYY-MM-DD date: ${value}`);
  return value;
}

/** Today's calendar date in the given IANA timezone. */
export function todayInTz(timeZone: string, now: Date = new Date()): DateStr {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDaysStr(dateStr: DateStr, days: number): DateStr {
  return format(addDays(parseISO(assertDateStr(dateStr)), days), 'yyyy-MM-dd');
}

/** b - a in calendar days. */
export function daysBetween(a: DateStr, b: DateStr): number {
  return differenceInCalendarDays(parseISO(assertDateStr(b)), parseISO(assertDateStr(a)));
}

export function isDue(nextReviewDate: DateStr | null, today: DateStr): boolean {
  return nextReviewDate !== null && nextReviewDate <= today;
}

export function isOverdue(nextReviewDate: DateStr | null, today: DateStr): boolean {
  return nextReviewDate !== null && nextReviewDate < today;
}

export function formatDisplay(dateStr: DateStr): string {
  return format(parseISO(assertDateStr(dateStr)), 'MMM d, yyyy');
}

/** Short human label relative to today, e.g. "Today", "Tomorrow", "in 3d", "2d overdue". */
export function relativeDayLabel(dateStr: DateStr | null, today: DateStr): string {
  if (!dateStr) return '—';
  const diff = daysBetween(today, dateStr);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1) return `in ${diff}d`;
  return `${-diff}d overdue`;
}

/**
 * Milliseconds until the next midnight in the given timezone.
 * Used by the dashboard countdown widget. DST days are approximated (±1h) on the boundary day.
 */
export function msUntilNextMidnight(timeZone: string, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const hour = get('hour') % 24;
  const elapsedMs = ((hour * 60 + get('minute')) * 60 + get('second')) * 1000 + now.getMilliseconds();
  return 24 * 60 * 60 * 1000 - elapsedMs;
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}
