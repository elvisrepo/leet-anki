import { execFile } from 'node:child_process';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

async function main() {
  const { DATABASE_URL, BACKUP_DIR, LEETANKI_PG_BIN } = process.env;
  if (!DATABASE_URL || !BACKUP_DIR || !LEETANKI_PG_BIN) throw new Error('Missing local database configuration.');
  const options = { migrationsFolder: './drizzle' };
  const migrations = readMigrationFiles(options);
  const latest = migrations.at(-1);
  if (!latest) throw new Error('The database migration bundle is empty.');
  const client = postgres(DATABASE_URL, { max: 1 });
  try {
    const [{ exists }] = await client`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`;
    const applied = exists ? await client`select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1` : [];
    const current = Number(applied[0]?.created_at ?? 0);
    if (current > latest.folderMillis) throw new Error('This database belongs to a newer LeetAnki version. Reinstall the newer version.');
    if (current !== 0 && current < latest.folderMillis) {
      const dir = path.join(BACKUP_DIR, 'before-upgrade');
      await mkdir(dir, { recursive: true });
      const target = path.join(dir, `${current}-to-${latest.folderMillis}.dump`);
      const temp = `${target}.tmp`;
      const database = new URL(DATABASE_URL);
      try {
        await promisify(execFile)(path.join(LEETANKI_PG_BIN, 'pg_dump.exe'),
          ['-Fc', '-f', temp, '-h', database.hostname, '-p', database.port, '-U', database.username, '-d', database.pathname.slice(1)],
          { windowsHide: true, env: { ...process.env, PGPASSWORD: database.password } });
        await rename(temp, target);
      } finally { await rm(temp, { force: true }); }
    }
    if (current < latest.folderMillis) await migrate(drizzle(client), options);
  } finally { await client.end({ timeout: 5 }); }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
