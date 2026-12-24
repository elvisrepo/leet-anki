/** Run destructive restore checks only in disposable databases, one fresh copy per test file. */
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
  const template = name, copy = `${name}_file`;
  for (const testFile of (process.argv.length > 2 ? process.argv.slice(2) : ['tests/daily-journal-db.test.ts', 'tests/analytics-db.test.ts', 'tests/recall-package-db.test.ts', 'tests/recall-rich-db.test.ts', 'tests/recall-text-db.test.ts', 'tests/recall-db.test.ts', 'tests/mistakes-db.test.ts', 'tests/solution-notes-db.test.ts', 'tests/behavioral-db.test.ts', 'tests/markdown-export-db.test.ts', 'tests/global-search-db.test.ts', 'tests/study-trash-db.test.ts', 'tests/journal-trash-db.test.ts', 'tests/note-trash-db.test.ts', 'tests/board-conflicts-db.test.ts', 'tests/study-conflicts-db.test.ts', 'tests/journal-conflicts-db.test.ts', 'tests/note-conflicts-db.test.ts', 'tests/journal-autosave-db.test.ts', 'tests/dashboard-db.test.ts', 'tests/practice-db.test.ts', 'tests/journal-assets-db.test.ts', 'tests/restore-images-db.test.ts', 'tests/knowledge-db.test.ts', 'tests/study-db.test.ts', 'tests/study-topics-db.test.ts', 'tests/study-shared-notes-db.test.ts', 'tests/ai-insights-db.test.ts'])) {
  // Restores add rows to shared tables, so a reused database would make files depend on each other.
  await admin.unsafe(`create database "${copy}" template "${template}"`);
  url.pathname = `/${copy}`;
  const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', testFile], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url.toString(), KNOWLEDGE_ISOLATED_DB: '1' },
    stdio: 'inherit',
  });
  await admin.unsafe(`drop database "${copy}" with (force)`);
  if (result.error) throw result.error;
  if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
  }
} finally {
  if (client) await client.end();
  if (created) await admin.unsafe(`drop database if exists "${name}_file" with (force)`);
  if (created) await admin.unsafe(`drop database "${name}" with (force)`);
  await admin.end();
}
