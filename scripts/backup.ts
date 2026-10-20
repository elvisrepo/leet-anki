import { join } from 'node:path';
import { backupDir, createBackup, listBackups } from '../lib/db-backup';

try {
  process.loadEnvFile('.env');
} catch {
  // env vars provided by the environment
}

async function main() {
  const file = await createBackup();
  const kept = await listBackups();
  console.log(
    `Backup written: ${join(backupDir(), file.name)} (${(file.bytes / 1024 / 1024).toFixed(2)} MB)`,
  );
  console.log(`Kept ${kept.length} backup(s) in ${backupDir()}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
