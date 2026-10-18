'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { NewEntryButton } from '@/components/new-entry-button';
import { Card, EmptyState } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { DateStr } from '@/lib/dates';
import { formatDisplay } from '@/lib/dates';
import {
  computeJournalMonth,
  monthKeyOf,
  shiftMonthKey,
  type JournalCalendarDay,
} from '@/lib/journal';
import type { JournalEntryListItem } from '@/lib/queries';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function dateLabel(date: DateStr, today: DateStr): string {
  if (date === today) return 'Today';
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (yesterday.toISOString().slice(0, 10) === date) return 'Yesterday';
  return formatDisplay(date);
}

function dayTitle(d: JournalCalendarDay): string {
  const noun = d.entryCount === 1 ? 'entry' : 'entries';
  return d.entryCount > 0 ? `${d.entryCount} ${noun} · ${d.date}` : `No entries · ${d.date}`;
}

export function JournalBrowser({
  entries,
  today,
}: {
  entries: JournalEntryListItem[];
  today: DateStr;
}) {
  const currentMonthKey = monthKeyOf(today);
  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const [selected, setSelected] = useState<DateStr | null>(null);

  const month = useMemo(
    () => computeJournalMonth(monthKey, today, entries.map((e) => e.entryDate)),
    [monthKey, today, entries],
  );

  const visible = selected ? entries.filter((e) => e.entryDate === selected) : entries;
  const selectedDay = selected ? month.days.find((d) => d.date === selected) ?? null : null;

  function go(delta: number) {
    setMonthKey(shiftMonthKey(monthKey, delta));
    setSelected(null);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start">
      <Card className="xl:sticky xl:top-20" data-testid="journal-calendar">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Previous month"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-panel-border text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
          >
            ‹
          </button>
          <div className="flex items-center gap-2">
            <span aria-live="polite" className="text-sm font-semibold text-white">
              {month.label}
            </span>
            {monthKey !== currentMonthKey && (
              <button
                type="button"
                onClick={() => {
                  setMonthKey(currentMonthKey);
                  setSelected(null);
                }}
                className="cursor-pointer rounded-md border border-panel-border px-1.5 py-0.5 text-[10px] font-medium text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
              >
                Today
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => go(1)}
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
              onClick={() => setSelected(selected === d.date ? null : d.date)}
              className={cn(
                'relative flex h-9 cursor-pointer items-center justify-center rounded-md text-xs tabular-nums transition-colors disabled:cursor-default',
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
            <p className="text-[11px] text-muted">Click a day to filter entries.</p>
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

      <div className="space-y-4">
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">
              Entries on {formatDisplay(selected)}
            </h2>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="cursor-pointer rounded-md border border-panel-border px-2 py-1 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
            >
              Show all
            </button>
          </div>
        )}

        {visible.length === 0 ? (
          <EmptyState>
            {entries.length === 0
              ? "No entries yet. Start one and pull in today's activity with one click."
              : `No entries on ${formatDisplay(selected!)}. Use the button under the calendar to start one.`}
          </EmptyState>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {visible.map((entry) => (
              <Link key={entry.id} href={`/journal/${entry.id}`} className="group">
                <Card className="h-full transition-colors group-hover:border-slate-500">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold tracking-wide text-accent uppercase">
                      {dateLabel(entry.entryDate, today)}
                    </span>
                    <span className="text-[11px] text-muted">
                      {entry.blockCount} block{entry.blockCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  {entry.title && <h2 className="mt-1 font-semibold text-white">{entry.title}</h2>}
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-300">
                    {entry.preview || 'Empty entry'}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
