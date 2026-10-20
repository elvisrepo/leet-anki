import { DbBackup } from '@/components/db-backup';
import { ImportExport } from '@/components/import-export';
import { SettingsForm } from '@/components/settings-form';
import { Card, CardTitle } from '@/components/ui';
import { listBackups } from '@/lib/db-backup';
import { getSettings } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const [appSettings, backups] = await Promise.all([getSettings(), listBackups()]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Settings</h1>
        <p className="text-sm text-muted">Study-day boundary, daily queue sizes, and backups.</p>
      </div>

      <Card>
        <CardTitle>Study preferences</CardTitle>
        <SettingsForm
          initial={{
            timezone: appSettings.timezone,
            dailyNewTarget: appSettings.dailyNewTarget,
            dailyReviewCap: appSettings.dailyReviewCap,
            scheduler: appSettings.scheduler,
          }}
        />
      </Card>

      <Card>
        <CardTitle>Data</CardTitle>
        <ImportExport />
      </Card>

      <Card>
        <CardTitle>Database backup</CardTitle>
        <DbBackup backups={backups} />
      </Card>
    </div>
  );
}
