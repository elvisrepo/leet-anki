import { DbBackup } from '@/components/db-backup';
import { ImportExport } from '@/components/import-export';
import { MarkdownExportSettings } from '@/components/markdown-export';
import { SettingsForm } from '@/components/settings-form';
import { SettingsWorkspace } from '@/components/settings-workspace';
import { SettingsInsights } from '@/components/settings-insights';
import { SettingsDesktop } from '@/components/settings-desktop';
import packageInfo from '@/package.json';
import { listBackups } from '@/lib/db-backup';
import { getSettings } from '@/lib/queries';
import { insightsAvailability } from '@/lib/ai-insights/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const [appSettings, backups, insights] = await Promise.all([getSettings(), listBackups(), insightsAvailability()]);
  const initial = { timezone: appSettings.timezone, dailyNewTarget: appSettings.dailyNewTarget, dailyReviewCap: appSettings.dailyReviewCap, scheduler: appSettings.scheduler };

  return (
    <SettingsWorkspace
      study={<SettingsForm key={JSON.stringify(initial)} initial={initial} timezones={Intl.supportedValuesOf('timeZone')} />}
      insights={<SettingsInsights status={insights} />}
      desktop={<SettingsDesktop version={packageInfo.version} build={process.env.LEETANKI_DESKTOP_BUILD || null} />}
      backups={
        <div className="space-y-6">
          <div>
            <h2 className="text-xl font-semibold text-white">Backups & data</h2>
            <p className="mt-1.5 text-sm text-muted">Take a copy of your work, or restore from a saved backup.</p>
          </div>
          <MarkdownExportSettings />
          <ImportExport />
          <details className="group rounded-xl border border-panel-border bg-panel">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-6">
              <span>
                <span className="block text-sm font-semibold text-slate-200">Database snapshots</span>
                <span className="mt-1 block text-xs text-muted">Advanced recovery · {backups.length} saved {backups.length === 1 ? 'snapshot' : 'snapshots'}</span>
              </span>
              <span className="text-muted transition-transform group-open:rotate-180" aria-hidden="true">⌄</span>
            </summary>
            <div className="border-t border-panel-border p-5 sm:p-6">
              <DbBackup backups={backups} retention={Number(process.env.BACKUP_KEEP ?? 14)} timezone={appSettings.timezone} />
            </div>
          </details>
        </div>
      }
    />
  );
}
