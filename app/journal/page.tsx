import { JournalBrowser } from '@/components/journal-browser';
import { NewEntryButton } from '@/components/new-entry-button';
import { getSettings, listJournalEntries } from '@/lib/queries';
import { todayInTz } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Journal' };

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

      <JournalBrowser entries={entries} today={today} />
    </div>
  );
}
