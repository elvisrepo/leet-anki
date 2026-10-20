import { count, isNotNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../lib/db/schema';
import { deleteRecordingFiles } from '../lib/recording-storage';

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
  const [recordingsBefore] = await db.select({ n: count() }).from(schema.attemptRecordings);
  const [progressBefore] = await db.select({ n: count() }).from(schema.progress);
  const [remindersBefore] = await db.select({ n: count() }).from(schema.reminderLog);
  const [boardsKept] = await db.select({ n: count() }).from(schema.designBoards);
  const [journalKept] = await db.select({ n: count() }).from(schema.journalEntries);
  const recordingFiles = (
    await db
      .select({ fileName: schema.attemptRecordings.fileName })
      .from(schema.attemptRecordings)
      .where(isNotNull(schema.attemptRecordings.fileName))
  ).flatMap((row) => row.fileName ?? []);

  await db.delete(schema.attemptRecordings);
  await db.delete(schema.attempts);
  await db.delete(schema.progress);
  await db.delete(schema.reminderLog);
  await deleteRecordingFiles(recordingFiles).catch((error) => {
    console.error('Could not remove recording files', error);
  });

  console.log(
    `Cleared ${attemptsBefore.n} attempts, ${recordingsBefore.n} recordings, ${progressBefore.n} progress rows and ${remindersBefore.n} reminder log rows. Kept ${boardsKept.n} design boards and ${journalKept.n} journal entries; problems, topics and settings untouched.`,
  );

  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
