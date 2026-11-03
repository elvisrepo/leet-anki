import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../lib/db/schema';
import { seedCustomProblems } from '../lib/db/seed-custom-problems';
import { seedProblemLists } from '../lib/db/seed-problem-lists';

try {
  process.loadEnvFile('.env');
} catch {
  // env vars provided by the environment
}

interface SeedTopic {
  slug: string;
  name: string;
  sortOrder: number;
}

interface SeedProblem {
  slug: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
  order: number;
  leetcodeUrl: string;
  neetcodeUrl: string;
  isPremium: boolean;
  patternTags: string[];
  track?: 'dsa' | 'design';
  followUps?: string[];
  description?: string;
  referenceImages?: { label: string; url: string }[];
}

interface SeedData {
  topics: SeedTopic[];
  problems: SeedProblem[];
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const data: SeedData = JSON.parse(readFileSync('seed/problems.json', 'utf8'));
const client = postgres(url, { max: 1 });
const db = drizzle(client);

async function main() {
  for (const t of data.topics) {
    await db
      .insert(schema.topics)
      .values(t)
      .onConflictDoUpdate({
        target: schema.topics.slug,
        set: { name: t.name, sortOrder: t.sortOrder },
      });
  }

  const topicRows = await db
    .select({ id: schema.topics.id, slug: schema.topics.slug })
    .from(schema.topics);
  const topicIdBySlug = new Map(topicRows.map((r) => [r.slug, r.id]));

  let inserted = 0;
  for (const p of data.problems) {
    const topicId = topicIdBySlug.get(p.topic);
    if (!topicId) throw new Error(`Unknown topic "${p.topic}" for problem ${p.slug}`);
    const values = {
      slug: p.slug,
      title: p.title,
      track: p.track ?? 'dsa',
      difficulty: p.difficulty,
      topicId,
      orderInTopic: p.order,
      leetcodeUrl: p.leetcodeUrl,
      neetcodeUrl: p.neetcodeUrl,
      isPremium: p.isPremium,
      patternTags: p.patternTags,
      interviewPrompts: p.followUps ?? [],
      description: p.description ?? null,
      referenceImages: p.referenceImages ?? [],
    };
    await db
      .insert(schema.problems)
      .values(values)
      .onConflictDoUpdate({
        target: schema.problems.slug,
        set: {
          title: values.title,
          track: values.track,
          difficulty: values.difficulty,
          topicId: values.topicId,
          orderInTopic: values.orderInTopic,
          leetcodeUrl: values.leetcodeUrl,
          neetcodeUrl: values.neetcodeUrl,
          isPremium: values.isPremium,
          patternTags: values.patternTags,
          interviewPrompts: values.interviewPrompts,
          description: values.description,
          referenceImages: values.referenceImages,
        },
      });
    inserted++;
  }

  await seedProblemLists(db);
  await seedCustomProblems(db);

  await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing();

  const [topicCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.topics);
  const [problemCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.problems);

  console.log(`Seeded/updated ${inserted} problems across ${topicCount.n} topics.`);
  console.log(`DB now has ${problemCount.n} problems.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => client.end());
