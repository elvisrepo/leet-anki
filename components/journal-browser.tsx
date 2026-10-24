'use client';

import { useMemo } from 'react';
import { NewEntryButton } from '@/components/new-entry-button';
import { Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { DateStr } from '@/lib/dates';
import { formatDisplay } from '@/lib/dates';
import {
  computeJournalMonth,
  monthKeyOf,
  type JournalCalendarDay,
} from '@/lib/journal';
import type { JournalEntryListItem } from '@/lib/queries';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function dayTitle(d: JournalCalendarDay): string {
  const noun = d.entryCount === 1 ? 'entry' : 'entries';
  return d.entryCount > 0 ? `${d.entryCount} ${noun} · ${d.date}` : `No entries · ${d.date}`;
}

export function JournalCalendar({
  entries, today, monthKey, selected, onMonth, onSelect,
}: {
  entries: JournalEntryListItem[];
  today: DateStr; monthKey: string; selected: DateStr | null; onMonth: (month: string) => void; onSelect: (day: DateStr | null) => void;
}) {
  const currentMonthKey = monthKeyOf(today);

  const month = useMemo(
    () => computeJournalMonth(monthKey, today, entries.map((e) => e.entryDate)),
    [monthKey, today, entries],
  );

  const selectedDay = selected ? month.days.find((d) => d.date === selected) ?? null : null;

  return (
      <Card className="!p-2" data-testid="journal-calendar">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => { const date = new Date(`${monthKey}-01T00:00:00Z`); date.setUTCMonth(date.getUTCMonth() - 1); onMonth(date.toISOString().slice(0, 7)); }}
            aria-label="Previous month"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-panel-border text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
          >
            ‹
          </button>
          <div className="flex items-center gap-2">
            <span aria-live="polite" className="text-xs font-semibold text-white">
              {month.label}
            </span>
            {monthKey !== currentMonthKey && (
              <button
                type="button"
                onClick={() => {
                  onMonth(currentMonthKey);
                  onSelect(null);
                }}
                className="cursor-pointer rounded-md border border-panel-border px-1.5 py-0.5 text-[10px] font-medium text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
              >
                Today
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => { const date = new Date(`${monthKey}-01T00:00:00Z`); date.setUTCMonth(date.getUTCMonth() + 1); onMonth(date.toISOString().slice(0, 7)); }}
            aria-label="Next month"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-panel-border text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
          >
            ›
          </button>
        </div>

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
            <button
              key={d.date}
              type="button"
              data-date={d.date}
              title={dayTitle(d)}
              aria-pressed={selected === d.date}
              disabled={d.isFuture}
              onClick={() => onSelect(selected === d.date ? null : d.date)}
              className={cn(
                'relative flex h-7 cursor-pointer items-center justify-center rounded-md text-xs tabular-nums transition-colors disabled:cursor-default',
                d.entryCount > 0 &&
                  'bg-accent/15 font-medium text-accent hover:bg-accent/25',
                d.entryCount === 0 && d.isFuture && 'text-slate-600',
                d.entryCount === 0 && !d.isFuture && !d.isToday && 'text-slate-400 hover:bg-white/5',
                d.entryCount === 0 && d.isToday && 'text-slate-200 hover:bg-white/5',
                d.isToday && 'ring-2 ring-sky-400',
                selected === d.date && 'bg-sky-500/80 font-semibold text-white hover:bg-sky-500/80',
              )}
            >
              {d.dayOfMonth}
              {d.entryCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-accent"
                />
              )}
            </button>
          ))}
        </div>

        <div className="mt-3 min-h-[52px] border-t border-panel-border pt-3">
          {!selectedDay ? (
            <p className="text-[11px] text-muted">Choose a day to filter.</p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                <span className="font-medium text-slate-300">{formatDisplay(selectedDay.date)}</span>
                <span>
                  {selectedDay.entryCount === 1 ? '1 entry' : `${selectedDay.entryCount} entries`}
                </span>
              </div>
              <NewEntryButton today={selectedDay.date} compact />
            </div>
          )}
        </div>
      </Card>

  );
}
