/** Run destructive restore checks only in a freshly created, disposable database. */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

try { process.loadEnvFile('.env'); } catch { /* CI may provide DATABASE_URL directly. */ }
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to a local PostgreSQL instance with CREATE DATABASE permission.');
const admin = postgres(process.env.DATABASE_URL, { max: 1 });
const name = `leet_knowledge_test_${randomUUID().replaceAll('-', '')}`;
const root = fileURLToPath(new URL('../', import.meta.url));
let created = false;
let client;
try {
  await admin.unsafe(`create database "${name}"`);
  created = true;
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${name}`;
  client = postgres(url.toString(), { max: 1 });
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  await client.end();
  client = undefined;
  const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/knowledge-db.test.ts'], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url.toString(), KNOWLEDGE_ISOLATED_DB: '1' },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if (client) await client.end();
  if (created) await admin.unsafe(`drop database "${name}" with (force)`);
  await admin.end();
}
