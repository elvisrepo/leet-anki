import { count } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../lib/db/schema';

try {
  process.loadEnvFile('.env');
} catch {
  // env vars provided by the environment
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');

  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client, { schema });

  const [attemptsBefore] = await db.select({ n: count() }).from(schema.attempts);
  const [progressBefore] = await db.select({ n: count() }).from(schema.progress);

  await db.delete(schema.attempts);
  await db.delete(schema.progress);

  console.log(
    `Cleared ${attemptsBefore.n} attempts and ${progressBefore.n} progress rows. Problems, topics and settings untouched.`,
  );

  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
