'use client';

import { useState } from 'react';
import Link from 'next/link';
import { OutcomeBadge } from '@/components/badges';
import { cn } from '@/lib/cn';
import { formatDisplay } from '@/lib/dates';
import type { CalendarDay, CalendarPayload } from '@/lib/calendar';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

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

export function CalendarWidget({ initial }: { initial: CalendarPayload }) {
  const [payload, setPayload] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  async function go(delta: number) {
    if (loading) return;
    setLoading(true);
    try {
      const key = shiftMonth(payload.monthKey, delta);
      const res = await fetch(`/api/calendar?month=${key}`);
      if (!res.ok) return;
      setPayload((await res.json()) as CalendarPayload);
      setSelected(null);
    } finally {
      setLoading(false);
    }
  }

  const selectedDay = payload.month.days.find((d) => d.date === selected) ?? null;
  const selectedAttempts = selected ? payload.attemptsByDay[selected] ?? [] : [];

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={loading}
          aria-label="Previous month"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-panel-border text-muted transition-colors hover:border-slate-500 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ‹
        </button>
        <span className="text-sm font-semibold text-white">{payload.month.label}</span>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={loading}
          aria-label="Next month"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-panel-border text-muted transition-colors hover:border-slate-500 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ›
        </button>
      </div>

      <div className={cn('transition-opacity', loading && 'pointer-events-none opacity-50')}>
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-muted">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: payload.month.leadingBlanks }, (_, i) => (
            <div key={`blank-${i}`} aria-hidden="true" />
          ))}
          {payload.month.days.map((d) => (
            <button
              key={d.date}
              type="button"
              title={tooltip(d)}
              onClick={() => setSelected(selected === d.date ? null : d.date)}
              className={cn(
                'flex h-8 cursor-pointer items-center justify-center rounded-md text-xs tabular-nums transition-colors',
                d.studied && 'bg-emerald-500/15 font-medium text-emerald-300 hover:bg-emerald-500/25',
                !d.studied &&
                  d.dueNotCleared &&
                  'border border-dashed border-rose-400/80 text-rose-300 hover:bg-rose-500/10',
                !d.studied &&
                  !d.dueNotCleared &&
                  d.isFuture &&
                  'text-slate-500 hover:bg-white/5',
                !d.studied &&
                  !d.dueNotCleared &&
                  !d.isFuture &&
                  !d.isToday &&
                  'text-slate-600 hover:bg-white/5',
                !d.studied && !d.dueNotCleared && d.isToday && 'text-slate-200 hover:bg-white/5',
                d.isToday && 'ring-2 ring-sky-400',
                selected === d.date && 'bg-sky-500/80 font-semibold text-white hover:bg-sky-500/80',
              )}
            >
              {d.dayOfMonth}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 min-h-[64px] border-t border-panel-border pt-3">
        {!selectedDay ? (
          <p className="text-[11px] text-muted">Click a day to see what you logged.</p>
        ) : (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-muted">
              <span>{formatDisplay(selectedDay.date)}</span>
              {selectedDay.dueNotCleared && (
                <span className="text-rose-300">review due, not cleared</span>
              )}
            </div>
            {selectedAttempts.length === 0 ? (
              <p className="text-xs text-muted">No attempts logged.</p>
            ) : (
              <ul className="space-y-1.5">
                {selectedAttempts.map((a, i) => (
                  <li key={`${a.slug}-${i}`} className="flex items-center justify-between gap-2">
                    <Link
                      href={`/problems/${a.slug}`}
                      className="truncate text-xs text-slate-200 transition-colors hover:text-accent hover:underline"
                    >
                      {a.title}
                    </Link>
                    <OutcomeBadge outcome={a.outcome} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-panel-border pt-2 text-[10px] text-muted">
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
