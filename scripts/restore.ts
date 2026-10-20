import { execFileSync } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { restoreBackup } from '../lib/db-backup';

try {
  process.loadEnvFile('.env');
} catch {
  // env vars provided by the environment
}

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--'));
const confirmed = args.includes('--yes');

function usage(): never {
  console.error('Usage: pnpm restore <backup.dump> --yes');
  console.error('Restores a pg_dump custom-format backup over the current database.');
  process.exit(1);
}

async function main() {
  if (!file || !confirmed) usage();

  const dir = dirname(file) === '' ? '.' : dirname(file);
  const name = basename(file);
  await restoreBackup(name, dir);

  const container = process.env.DB_CONTAINER ?? 'leet-anki-db';
  const user = process.env.DB_USER ?? 'leet';
  const database = process.env.DB_NAME ?? 'leet_anki';
  const counts = execFileSync(
    'docker',
    [
      'exec', container, 'psql', '-U', user, '-d', database, '-At',
      '-c',
      "select 'attempts=' || count(*) from attempts union all select 'progress=' || count(*) from progress union all select 'boards=' || count(*) from design_boards union all select 'journal=' || count(*) from journal_entries",
    ],
  ).toString().trim();
  console.log(`Restored ${join(dir, name)} into ${database}.`);
  console.log(counts.split('\n').join('  '));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
