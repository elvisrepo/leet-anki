import Link from 'next/link';
import { NewEntryButton } from '@/components/new-entry-button';
import { Card, EmptyState } from '@/components/ui';
import { formatDisplay, todayInTz } from '@/lib/dates';
import { getSettings, listJournalEntries } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Journal' };

function dateLabel(dateStr: string, today: string): string {
  if (dateStr === today) return 'Today';
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (yesterday.toISOString().slice(0, 10) === dateStr) return 'Yesterday';
  return formatDisplay(dateStr);
}

export default async function JournalPage() {
  const [entries, appSettings] = await Promise.all([listJournalEntries(), getSettings()]);
  const today = todayInTz(appSettings.timezone);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Journal</h1>
          <p className="mt-1 text-sm text-muted">
            Write what you did — text, drawings, screenshots and video links.
          </p>
        </div>
        <NewEntryButton today={today} />
      </div>

      {entries.length === 0 ? (
        <EmptyState>
          No entries yet. Start one and pull in today&apos;s activity with one click.
        </EmptyState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {entries.map((entry) => (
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
                {entry.title && (
                  <h2 className="mt-1 font-semibold text-white">{entry.title}</h2>
                )}
                <p className="mt-1.5 line-clamp-2 text-sm text-slate-300">
                  {entry.preview || 'Empty entry'}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
