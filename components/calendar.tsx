import { cn } from '@/lib/cn';
import type { CalendarDay, CalendarMonth } from '@/lib/calendar';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function tooltip(d: CalendarDay): string {
  const parts = [d.date];
  if (d.attemptsCount > 0) {
    parts.push(`${d.attemptsCount} attempt${d.attemptsCount === 1 ? '' : 's'}`);
  } else if (d.dueNotCleared) {
    parts.push('review due, not cleared');
  } else if (d.isToday) {
    parts.push('today');
  } else if (d.isFuture) {
    parts.push('future');
  } else {
    parts.push('no activity');
  }
  return parts.join(' · ');
}

export function CalendarWidget({ month }: { month: CalendarMonth }) {
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-muted">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: month.leadingBlanks }, (_, i) => (
          <div key={`blank-${i}`} aria-hidden="true" />
        ))}
        {month.days.map((d) => (
          <div
            key={d.date}
            title={tooltip(d)}
            className={cn(
              'flex h-8 items-center justify-center rounded-md text-xs tabular-nums',
              d.studied && 'bg-emerald-500/15 font-medium text-emerald-300',
              !d.studied && d.dueNotCleared && 'border border-dashed border-rose-400/80 text-rose-300',
              !d.studied && !d.dueNotCleared && d.isFuture && 'text-slate-500',
              !d.studied && !d.dueNotCleared && !d.isFuture && !d.isToday && 'text-slate-600',
              !d.studied && !d.dueNotCleared && d.isToday && 'text-slate-200',
              d.isToday && 'ring-2 ring-sky-400',
            )}
          >
            {d.dayOfMonth}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-emerald-500/60" />
          Studied
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm border border-dashed border-rose-400/80" />
          Due, missed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm ring-2 ring-sky-400" />
          Today
        </span>
      </div>
    </div>
  );
}
